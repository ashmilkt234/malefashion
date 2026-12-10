const Cart = require("../../models/cartSchema");
const Order = require("../../models/orderSchema");
const Product = require("../../models/productSchema");
const Address = require("../../models/addressSchema");
const User = require("../../models/userSchema");
const Category = require("../../models/categorySchema");
const Coupon = require("../../models/couponSchema");
const couponController = require("./couponController");
const { creditWallet, debitWallet } = require("./walletController");
const Razorpay = require("razorpay");
const crypto = require("crypto");
const { render } = require("ejs");
const { validateAddressInput, INDIAN_STATES } = require("../../utils/addressValidation");

const getRazorpayInstance = () => {
  const key_id = process.env.RAZORPAY_KEY_ID || process.env.Test_API_Key;
  const key_secret = process.env.RAZORPAY_KEY_SECRET || process.env.Test_Key_Secret;
  if (!key_id || !key_secret) {
    return null;
  }
  return new Razorpay({ key_id, key_secret });
};

// ✅ Helper to validate cart items before checkout/order placement
const validateCartProducts = async (cartItems) => {
  const unavailableProducts = [];

  for (const item of cartItems) {
    const productId = item.product_id?._id || item.product_id;
    if (!productId) {
      unavailableProducts.push("Unknown product");
      continue;
    }

    const product = await Product.findById(productId).populate("category");

    // Conditions:
    // 1. Listed: product.isListed !== false and product.category.isListed !== false
    // 2. Not deleted: product.isDeleted !== true and product.category.isDeleted !== true
    // 3. Not blocked: product.isBlocked !== true
    // 4. In stock: product.quantity > 0 and product.quantity >= item.quantity
    const isDeleted = !product || product.isDeleted === true;
    const isBlocked = Boolean(product?.isBlocked);
    const isUnlisted = Boolean(
      (product && product.isListed === false) ||
      (product?.category && (product.category.isListed === false || product.category.isDeleted === true))
    );
    const isOutOfStock = !product || product.quantity <= 0 || product.quantity < item.quantity || (product.status && product.status !== "Available");

    if (isDeleted || isBlocked || isUnlisted || isOutOfStock) {
      const name = product?.productName || item.product_id?.productName || "Product";
      if (!unavailableProducts.includes(name)) {
        unavailableProducts.push(name);
      }
    }
  }

  return unavailableProducts;
};

const loadCheckout = async (req, res) => {
  try {
    const userId = req.session.user;
    console.log("checkout session", userId);
    if (!userId) return res.redirect("/login");

    const cart = await Cart.findOne({ user_id: userId })
      .populate("items.product_id");
    console.log("cart", cart);

    if (!cart || cart.items.length === 0) {
      return res.redirect("/cart");
    }

    const validItems = cart.items.filter(item => {
      if (!item.product_id) {
        console.log("Invalid: no product_id");
        return false;
      }
      const p = item.product_id;
      const stock = p.quantity ?? 0;
      console.log(`Item ${p.productName || p._id}: deleted=${p.isDeleted}, stock=${stock}, needed=${item.quantity}`);
      return !p.isDeleted && !p.isBlocked && p.isListed !== false && p.quantity >= item.quantity;
    });

    if (validItems.length === 0) {
      console.log("Warning: no valid item");
    }

    let subtotal = 0;
    validItems.forEach(item => {
      const itemPrice = (item.price && item.price > 0) ? item.price : item.product_id.salesPrice;
      subtotal += itemPrice * item.quantity;
    });
    console.log("validItems count:", validItems.length);

    const deliveryCharge = 50;
    const tax = Math.round(subtotal * 0.05);
    const total = subtotal + deliveryCharge + tax;

    const addresses = await Address.find({ user_id: userId }).lean();
    console.log("About to render checkout", addresses);
    console.log("subtotal:", subtotal);

    res.render("user/checkout", {
      cart: { ...cart.toObject(), items: validItems },
      subtotal: subtotal.toFixed(2),
      deliveryCharge: deliveryCharge.toFixed(2),
      tax: tax.toFixed(2),
      total: total.toFixed(2),
      addresses,
      indianStates: INDIAN_STATES,
      productDiscount: 0,
      totalDiscount: 0,
      title: "Checkout",
      errorMessage: validItems.length === 0 ? "No valid items available (out of stock or deleted)" : null
    });

  } catch (error) {
    console.error("Checkout error:", error);
    res.redirect("/cart?error=server_error");
  }
};

const proceedToPayment = async (req, res) => {
  try {
    const userId = req.session.user;
    const { selectedAddress } = req.body;

    console.log("[PROCEED] User ID:", userId);
    console.log("[PROCEED] Received selectedAddress:", selectedAddress);

    if (!userId) {
      return res.status(401).json({ success: false, message: "Please login" });
    }

    if (!selectedAddress) {
      return res.status(400).json({ success: false, message: "Please select an address" });
    }

    // Check cart
    const cart = await Cart.findOne({ user_id: userId }).populate("items.product_id");
    if (!cart || cart.items.length === 0) {
      return res.status(400).json({ success: false, message: "Your cart is empty." });
    }

    // ✅ VALIDATION: Check for blocked, deleted, unlisted, or out-of-stock products
    const unavailableProducts = await validateCartProducts(cart.items);
    if (unavailableProducts.length > 0) {
      return res.status(400).json({
        success: false,
        isProductUnavailable: true,
        title: "Product Unavailable!",
        message: "Some products in your cart are currently unavailable. Please remove them from your cart and try again.",
        unavailableProducts,
        productName: unavailableProducts.join(", ")
      });
    }

    // Find address and verify ownership
    const address = await Address.findOne({
      _id: selectedAddress,
      user_id: userId
    });

    if (!address) {
      return res.status(401).json({ success: false, message: "Invalid or unauthorized address" });
    }

    // Save to session
    if (!req.session.checkout) {
      req.session.checkout = {};
    }
    req.session.checkout.selectedAddress = selectedAddress.toString();

    // Force save session
    req.session.save((err) => {
      if (err) console.error("Session save failed:", err);
    });

    console.log("[PROCEED] Session after save:", req.session.checkout);

    res.status(500).json({ success: true, render: "/payment" });
  } catch (error) {
    console.error("Proceed to payment error:", error);
    res.status(500).json({ success: false, message: "Something went wrong" });
  }
};

const placeOrder = async (req, res) => {
  try {
    const userId = req.session.user;
    const { comments, paymentMethod: reqPaymentMethod } = req.body;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Please login" });
    }

    const checkout = req.session.checkout || {};
    if (!checkout.selectedAddress) {
      return res.status(400).json({ success: false, message: "No address selected" });
    }

    const address = await Address.findById(checkout.selectedAddress);
    if (!address) {
      return res.status(400).json({ success: false, message: "Invalid address" });
    }

    const cart = await Cart.findOne({ user_id: userId }).populate("items.product_id");
    if (!cart || cart.items.length === 0) {
      return res.status(400).json({ success: false, message: "Cart empty" });
    }

    // ✅ VALIDATION: Check for blocked, deleted, unlisted, or unavailable products before placing order
    const unavailableProducts = await validateCartProducts(cart.items);
    if (unavailableProducts.length > 0) {
      return res.status(400).json({
        success: false,
        isProductUnavailable: true,
        title: "Product Unavailable!",
        message: "Some products in your cart are currently unavailable. Please remove them from your cart and try again.",
        unavailableProducts,
        productName: unavailableProducts.join(", ")
      });
    }

    let subtotal = 0;
    const orderItems = cart.items.map(item => {
      const itemPrice = (item.price && item.price > 0) ? item.price : item.product_id.salesPrice;
      subtotal += itemPrice * item.quantity;
      return {
        productId: item.product_id._id,
        quantity: item.quantity,
        price: itemPrice,
        size: item.size || "M"
      };
    });

    const deliveryCharge = 50;
    const tax = Math.round(subtotal * 0.05);

    let couponDiscount = 0;
    let couponCode = "";
    let appliedCouponDoc = null;

    if (req.session.coupon) {
      const couponDoc = await Coupon.findById(req.session.coupon.couponId);
      const now = new Date();
      if (
        couponDoc &&
        couponDoc.isActive &&
        new Date(couponDoc.expiryDate) >= now &&
        (!couponDoc.usageLimit || couponDoc.usedCount < couponDoc.usageLimit) &&
        subtotal >= (couponDoc.minOrderAmount || 0)
      ) {
        couponCode = couponDoc.code;
        if (couponDoc.discountType === "percentage") {
          couponDiscount = Math.round((subtotal * couponDoc.discountValue) / 100);
          if (couponDoc.maxDiscount && couponDiscount > couponDoc.maxDiscount) {
            couponDiscount = couponDoc.maxDiscount;
          }
        } else {
          couponDiscount = couponDoc.discountValue;
        }
        couponDiscount = Math.min(couponDiscount, subtotal);
        appliedCouponDoc = couponDoc;
      }
    }

    const totalAmount = Math.max(0, subtotal - couponDiscount + deliveryCharge + tax);

    // ─── Wallet Payment ──────────────────────────────────────────────────────
    const isWalletPayment = reqPaymentMethod === "wallet";
    if (isWalletPayment) {
      const userDoc = await User.findById(userId);
      if (!userDoc || (userDoc.wallet || 0) < totalAmount) {
        return res.status(400).json({
          success: false,
          message: `Insufficient wallet balance. Available: ₹${userDoc?.wallet || 0}, Required: ₹${totalAmount}`
        });
      }
    }

    const orderAddress = {
      name: address.name,
      phone: address.phone,
      address_line: address.address_line,
      city: address.city,
      district: address.district,
      state: address.state,
      pincode: address.pincode,
      country: address.country
    };

    const paymentMethod = isWalletPayment ? "wallet" : "cod";
    const paymentStatus = isWalletPayment ? "Paid" : "Pending";

    const newOrder = new Order({
      userId,
      items: orderItems,
      address: orderAddress,
      subtotal,
      deliveryCharge,
      tax,
      couponCode,
      couponDiscount,
      totalAmount,
      paymentMethod,
      paymentStatus,
      comments: comments || ""
    });

    await newOrder.save();

    // Debit wallet after order is saved (we have the orderID now)
    if (isWalletPayment) {
      const { debitWallet } = require("./walletController");
      await debitWallet(
        userId,
        totalAmount,
        `Payment for order #${newOrder.orderID}`,
        newOrder._id,
        newOrder.orderID
      );
    }

    if (appliedCouponDoc) {
      await Coupon.findByIdAndUpdate(appliedCouponDoc._id, {
        $inc: { usedCount: 1 },
        $push: {
          usedBy: {
            userId,
            orderId: newOrder._id,
            usedAt: new Date()
          }
        }
      });
      delete req.session.coupon;
    }

    for (let item of cart.items) {
      await Product.findByIdAndUpdate(
        item.product_id._id,
        { $inc: { quantity: -item.quantity } }
      );
      if (item.size) {
        await Product.updateOne(
          { _id: item.product_id._id, "variants.size": item.size },
          { $inc: { "variants.$.stock": -item.quantity } }
        );
      }
    }

    cart.items = [];
    await cart.save();
    delete req.session.checkout;

    const successMsg = isWalletPayment
      ? "Order placed successfully using Wallet!"
      : "Order placed successfully with Cash on Delivery!";

    res.status(200).json({
      success: true,
      message: successMsg,
      orderId: newOrder._id
    });

  } catch (error) {
    console.error("Place order error:", error);
    res.status(500).json({ success: false, message: error.message || "Something went wrong" });
  }
};

// Payment loading page
const getPaymentPage = async (req, res) => {
  try {
    const userId = req.session.user;
    if (!userId) return res.redirect("/login");

    const checkout = req.session.checkout || {};
    if (!checkout.selectedAddress) {
      console.log("No address in session - redirecting to checkout");
      return res.redirect("/checkout?error=no_address_selected");
    }

    const address = await Address.findById(checkout.selectedAddress);
    if (!address) {
      return res.redirect("/checkout?error=invalid_address");
    }

    const cart = await Cart.findOne({ user_id: userId }).populate({
      path: "items.product_id",
      populate: { path: "category", select: "name" }
    });

    if (!cart || cart.items.length === 0) {
      return res.redirect("/cart?error=cart_empty");
    }

    // Check if any product is unavailable when loading payment page
    const unavailableProducts = await validateCartProducts(cart.items);
    if (unavailableProducts.length > 0) {
      return res.redirect("/cart?error=product_unavailable");
    }

    let subtotal = 0;
    cart.items.forEach(item => {
      const itemPrice = (item.price && item.price > 0) ? item.price : item.product_id.salesPrice;
      subtotal += itemPrice * item.quantity;
    });
    const deliveryCharge = 50;

    let couponDiscount = 0;
    let couponCode = "";
    if (req.session.coupon) {
      const couponDoc = await Coupon.findById(req.session.coupon.couponId);
      const now = new Date();
      if (
        couponDoc &&
        couponDoc.isActive &&
        new Date(couponDoc.expiryDate) >= now &&
        (!couponDoc.usageLimit || couponDoc.usedCount < couponDoc.usageLimit) &&
        subtotal >= (couponDoc.minOrderAmount || 0)
      ) {
        couponCode = couponDoc.code;
        if (couponDoc.discountType === "percentage") {
          couponDiscount = Math.round((subtotal * couponDoc.discountValue) / 100);
          if (couponDoc.maxDiscount && couponDiscount > couponDoc.maxDiscount) {
            couponDiscount = couponDoc.maxDiscount;
          }
        } else {
          couponDiscount = couponDoc.discountValue;
        }
        couponDiscount = Math.min(couponDiscount, subtotal);
        req.session.coupon.discount = couponDiscount;
      } else {
        delete req.session.coupon;
      }
    }

    const total = Math.max(0, subtotal - couponDiscount + deliveryCharge);

    // Fetch wallet balance
    const userDoc = await User.findById(userId).lean();
    const walletBalance = userDoc?.wallet || 0;

    res.render("user/payment", {
      subtotal: subtotal.toFixed(2),
      deliveryCharge: deliveryCharge.toFixed(2),
      couponDiscount: couponDiscount.toFixed(2),
      couponCode,
      total: total.toFixed(2),
      address,
      cartItems: cart.items,
      previewItem: cart.items[0]?.product_id || null,
      walletBalance,
      title: "Payment - Cash on Delivery"
    });
  } catch (error) {
    console.error(error);
    res.redirect("/cart?error=something_went_wrong");
  }
};

const addAddressFromCheckout = async (req, res) => {
  try {
    const userId = req.session.user;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Please log in to continue." });
    }

    // Comprehensive validation & sanitization
    const validation = validateAddressInput(req.body);
    if (!validation.isValid) {
      const firstErrorMessage = Object.values(validation.errors)[0];
      return res.status(400).json({
        success: false,
        message: firstErrorMessage,
        errors: validation.errors
      });
    }

    const sanitized = validation.sanitized;
    const { is_default } = req.body;

    const existingCount = await Address.countDocuments({ user_id: userId });
    const shouldBeDefault = is_default === true || is_default === 'true' || existingCount === 0;

    if (shouldBeDefault && existingCount > 0) {
      await Address.updateMany({ user_id: userId }, { $set: { is_default: false } });
    }

    // Whitelist sanitized fields to prevent mass assignment
    const newAddress = await Address.create({
      user_id: userId,
      name: sanitized.name,
      phone: sanitized.phone,
      house_name: sanitized.house_name,
      street: sanitized.street,
      address_line: sanitized.address_line,
      landmark: sanitized.landmark,
      city: sanitized.city,
      district: sanitized.district,
      state: sanitized.state,
      pincode: sanitized.pincode,
      country: sanitized.country,
      alternate_phone: sanitized.alternate_phone,
      is_default: shouldBeDefault
    });

    if (!req.session.checkout) {
      req.session.checkout = {};
    }
    req.session.checkout.selectedAddress = newAddress._id.toString();

    return res.status(200).json({
      success: true,
      message: "Address added successfully!",
      address: newAddress
    });
  } catch (error) {
    console.error("Add address from checkout error:", error);
    const msg = error.name === "ValidationError"
      ? Object.values(error.errors).map(e => e.message).join(", ")
      : "Failed to save address. Please try again.";
    return res.status(500).json({ success: false, message: msg });
  }
};

// Create Razorpay Order
const createRazorpayOrder = async (req, res) => {
  try {
    const userId = req.session.user;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Please login to proceed" });
    }

    const checkout = req.session.checkout || {};
    if (!checkout.selectedAddress) {
      return res.status(400).json({ success: false, message: "Please select a delivery address" });
    }

    const address = await Address.findById(checkout.selectedAddress);
    if (!address) {
      return res.status(400).json({ success: false, message: "Invalid delivery address" });
    }

    const cart = await Cart.findOne({ user_id: userId }).populate("items.product_id");
    if (!cart || cart.items.length === 0) {
      return res.status(400).json({ success: false, message: "Your cart is empty" });
    }

    // Validate cart items
    const unavailableProducts = await validateCartProducts(cart.items);
    if (unavailableProducts.length > 0) {
      return res.status(400).json({
        success: false,
        isProductUnavailable: true,
        title: "Product Unavailable!",
        message: "Some products in your cart are currently unavailable. Please remove them from your cart and try again.",
        unavailableProducts,
        productName: unavailableProducts.join(", ")
      });
    }

    let subtotal = 0;
    cart.items.forEach(item => {
      const itemPrice = (item.price && item.price > 0) ? item.price : item.product_id.salesPrice;
      subtotal += itemPrice * item.quantity;
    });

    const deliveryCharge = 50;
    const tax = Math.round(subtotal * 0.05);

    let couponDiscount = 0;
    if (req.session.coupon) {
      const couponDoc = await Coupon.findById(req.session.coupon.couponId);
      const now = new Date();
      if (
        couponDoc &&
        couponDoc.isActive &&
        new Date(couponDoc.expiryDate) >= now &&
        (!couponDoc.usageLimit || couponDoc.usedCount < couponDoc.usageLimit) &&
        subtotal >= (couponDoc.minOrderAmount || 0)
      ) {
        if (couponDoc.discountType === "percentage") {
          couponDiscount = Math.round((subtotal * couponDoc.discountValue) / 100);
          if (couponDoc.maxDiscount && couponDiscount > couponDoc.maxDiscount) {
            couponDiscount = couponDoc.maxDiscount;
          }
        } else {
          couponDiscount = couponDoc.discountValue;
        }
        couponDiscount = Math.min(couponDiscount, subtotal);
      }
    }

    const totalAmount = Math.max(0, subtotal - couponDiscount + deliveryCharge + tax);

    const razorpay = getRazorpayInstance();
    if (!razorpay) {
      return res.status(400).json({
        success: false,
        message: "Razorpay is not configured. Please add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env"
      });
    }

    const amountInPaise = Math.round(totalAmount * 100);
    const options = {
      amount: amountInPaise,
      currency: "INR",
      receipt: `rcpt_${Date.now().toString().slice(-10)}`,
      notes: {
        userId: userId.toString(),
        addressId: address._id.toString()
      }
    };

    const rzpOrder = await razorpay.orders.create(options);
    const user = await User.findById(userId).lean();

    return res.status(200).json({
      success: true,
      razorpayOrder: rzpOrder,
      keyId: process.env.RAZORPAY_KEY_ID || process.env.Test_API_Key,
      totalAmount,
      user: {
        name: user?.name || address.name || "Customer",
        email: user?.email || "",
        phone: address.phone || user?.phone || ""
      }
    });

  } catch (error) {
    console.error("Create Razorpay Order Error:", error);
    return res.status(500).json({ success: false, message: "Failed to initiate online payment. Please try again." });
  }
};

// Verify Razorpay Payment and Place Order
const verifyRazorpayPayment = async (req, res) => {
  try {
    const userId = req.session.user;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Please login" });
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, comments } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ success: false, message: "Payment details missing" });
    }

    // Signature verification
    const secret = process.env.RAZORPAY_KEY_SECRET || process.env.Test_Key_Secret;
    if (!secret) {
      return res.status(400).json({ success: false, message: "Razorpay secret key missing on server" });
    }

    const hmac = crypto.createHmac("sha256", secret);
    hmac.update(`${razorpay_order_id}|${razorpay_payment_id}`);
    const generatedSignature = hmac.digest("hex");

    if (generatedSignature !== razorpay_signature) {
      return res.status(400).json({ success: false, message: "Payment verification failed: Signature mismatch" });
    }

    const checkout = req.session.checkout || {};
    const address = await Address.findById(checkout.selectedAddress);
    if (!address) {
      return res.status(400).json({ success: false, message: "Invalid delivery address" });
    }

    const cart = await Cart.findOne({ user_id: userId }).populate("items.product_id");
    if (!cart || cart.items.length === 0) {
      return res.status(400).json({ success: false, message: "Cart is empty" });
    }

    // Validate cart products
    const unavailableProducts = await validateCartProducts(cart.items);
    if (unavailableProducts.length > 0) {
      return res.status(400).json({
        success: false,
        isProductUnavailable: true,
        title: "Product Unavailable!",
        message: "Some products in your cart are currently unavailable. Please remove them from your cart and try again.",
        unavailableProducts,
        productName: unavailableProducts.join(", ")
      });
    }

    let subtotal = 0;
    const orderItems = cart.items.map(item => {
      const itemPrice = (item.price && item.price > 0) ? item.price : item.product_id.salesPrice;
      subtotal += itemPrice * item.quantity;
      return {
        productId: item.product_id._id,
        quantity: item.quantity,
        price: itemPrice,
        size: item.size || "M"
      };
    });

    const deliveryCharge = 50;
    const tax = Math.round(subtotal * 0.05);

    let couponDiscount = 0;
    let couponCode = "";
    let appliedCouponDoc = null;
    if (req.session.coupon) {
      const couponDoc = await Coupon.findById(req.session.coupon.couponId);
      const now = new Date();
      if (
        couponDoc &&
        couponDoc.isActive &&
        new Date(couponDoc.expiryDate) >= now &&
        (!couponDoc.usageLimit || couponDoc.usedCount < couponDoc.usageLimit) &&
        subtotal >= (couponDoc.minOrderAmount || 0)
      ) {
        couponCode = couponDoc.code;
        if (couponDoc.discountType === "percentage") {
          couponDiscount = Math.round((subtotal * couponDoc.discountValue) / 100);
          if (couponDoc.maxDiscount && couponDiscount > couponDoc.maxDiscount) {
            couponDiscount = couponDoc.maxDiscount;
          }
        } else {
          couponDiscount = couponDoc.discountValue;
        }
        couponDiscount = Math.min(couponDiscount, subtotal);
        appliedCouponDoc = couponDoc;
      }
    }

    const totalAmount = Math.max(0, subtotal - couponDiscount + deliveryCharge + tax);

    const orderAddress = {
      name: address.name,
      phone: address.phone,
      address_line: address.address_line,
      city: address.city,
      district: address.district,
      state: address.state,
      pincode: address.pincode,
      country: address.country
    };

    const newOrder = new Order({
      userId,
      items: orderItems,
      address: orderAddress,
      subtotal,
      deliveryCharge,
      tax,
      couponCode,
      couponDiscount,
      totalAmount,
      paymentMethod: "razorpay",
      paymentStatus: "Paid",
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      status: "Pending",
      comments: comments || ""
    });

    await newOrder.save();

    if (appliedCouponDoc) {
      await Coupon.findByIdAndUpdate(appliedCouponDoc._id, {
        $inc: { usedCount: 1 },
        $push: {
          usedBy: {
            userId,
            orderId: newOrder._id,
            usedAt: new Date()
          }
        }
      });
      delete req.session.coupon;
    }

    // Decrement product and variant stocks
    for (let item of cart.items) {
      await Product.findByIdAndUpdate(
        item.product_id._id,
        { $inc: { quantity: -item.quantity } }
      );
      if (item.size) {
        await Product.updateOne(
          { _id: item.product_id._id, "variants.size": item.size },
          { $inc: { "variants.$.stock": -item.quantity } }
        );
      }
    }

    cart.items = [];
    await cart.save();
    delete req.session.checkout;

    return res.status(200).json({
      success: true,
      message: "Payment successful and order placed!",
      orderId: newOrder._id
    });

  } catch (error) {
    console.error("Verify Razorpay Payment Error:", error);
    return res.status(500).json({ success: false, message: "Failed to process payment and order" });
  }
};

const getPaymentFailedPage = async (req, res) => {
  try {
    const userId = req.session.user;
    if (!userId) return res.redirect("/login");

    const reason = typeof req.query.reason === "string" ? req.query.reason.trim().slice(0, 300) : "";
    const method = typeof req.query.method === "string" ? req.query.method.trim().toLowerCase() : "razorpay";

    const checkout = req.session.checkout || {};
    let hasActiveCheckout = false;

    if (checkout.selectedAddress) {
      const [address, cart] = await Promise.all([
        Address.findOne({ _id: checkout.selectedAddress, user_id: userId }).lean(),
        Cart.findOne({ user_id: userId }).select("items").lean()
      ]);
      if (address && cart && Array.isArray(cart.items) && cart.items.length > 0) {
        hasActiveCheckout = true;
      }
    }

    return res.render("user/payment-failed", {
      title: "Payment Failed",
      reason,
      method,
      hasActiveCheckout,
      canRetryRazorpay: hasActiveCheckout && method === "razorpay"
    });
  } catch (error) {
    console.error("Get Payment Failed Page Error:", error);
    return res.render("user/payment-failed", {
      title: "Payment Failed",
      reason: "",
      method: "razorpay",
      hasActiveCheckout: false,
      canRetryRazorpay: false
    });
  }
};
const paymentFailed = async (req, res) => {
  try {
    res.render('user/payment-failed');
  } catch (error) {
    console.error('Payment failed page error:', error);
    res.status(500).send('Internal Server Error');
  }
};

module.exports = {
  loadCheckout,
  placeOrder,
  getPaymentPage,
  getPaymentFailedPage,
  proceedToPayment,
  addAddressFromCheckout,
  createRazorpayOrder,
  verifyRazorpayPayment,
  applyCoupon: couponController.applyCoupon,
  removeCoupon: couponController.removeCoupon,
  getAvailableCoupons: couponController.getAvailableCoupons,paymentFailed 

};
