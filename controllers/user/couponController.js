const Coupon = require("../../models/couponSchema");
const Cart = require("../../models/cartSchema");

// Helper to calculate cart subtotal for a user
const getCartSubtotal = async (userId) => {
  const cart = await Cart.findOne({ user_id: userId }).populate("items.product_id");
  if (!cart || !cart.items || cart.items.length === 0) return 0;

  let subtotal = 0;
  cart.items.forEach((item) => {
    const p = item.product_id;
    if (p && !p.isDeleted && !p.isBlocked && p.isListed !== false && p.quantity >= item.quantity) {
      const price = item.price && item.price > 0 ? item.price : p.salesPrice;
      subtotal += price * item.quantity;
    }
  });
  return subtotal;
};

// Apply Coupon
const applyCoupon = async (req, res) => {
  try {
    const userId = req.session.user;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Please log in to apply a coupon." });
    }

    const { code } = req.body;
    const cleanCode = (code || "").trim().toUpperCase();

    if (!cleanCode) {
      return res.status(400).json({ success: false, message: "Please enter a coupon code." });
    }

    const coupon = await Coupon.findOne({ code: cleanCode });
    if (!coupon) {
      return res.status(404).json({ success: false, message: "Invalid coupon code." });
    }

    if (!coupon.isActive) {
      return res.status(400).json({ success: false, message: "This coupon is no longer active." });
    }

    const now = new Date();
    if (new Date(coupon.expiryDate) < now) {
      return res.status(400).json({ success: false, message: "This coupon has expired." });
    }

    if (coupon.startDate && new Date(coupon.startDate) > now) {
      return res.status(400).json({ success: false, message: "This coupon is not active yet." });
    }

    // Check overall usage limit
    if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
      return res.status(400).json({ success: false, message: "Coupon usage limit has been reached." });
    }

    // Check per-user limit
    const userUsageCount = (coupon.usedBy || []).filter(
      (entry) => entry.userId && entry.userId.toString() === userId.toString()
    ).length;

    if (userUsageCount >= (coupon.perUserLimit || 1)) {
      return res.status(400).json({
        success: false,
        message: `You have already used this coupon the maximum allowed times (${coupon.perUserLimit || 1}).`,
      });
    }

    // Check cart subtotal
    const subtotal = await getCartSubtotal(userId);
    if (subtotal <= 0) {
      return res.status(400).json({ success: false, message: "Your cart has no eligible items." });
    }

    if (coupon.minOrderAmount > 0 && subtotal < coupon.minOrderAmount) {
      return res.status(400).json({
        success: false,
        message: `Minimum order amount of ₹${coupon.minOrderAmount} is required to apply this coupon. Your subtotal is ₹${subtotal.toFixed(2)}.`,
      });
    }

    // Calculate discount
    let discount = 0;
    if (coupon.discountType === "percentage") {
      discount = Math.round((subtotal * coupon.discountValue) / 100);
      if (coupon.maxDiscount && discount > coupon.maxDiscount) {
        discount = coupon.maxDiscount;
      }
    } else if (coupon.discountType === "flat") {
      discount = coupon.discountValue;
    }

    // Discount cannot exceed subtotal
    discount = Math.min(discount, subtotal);

    // Save in session
    req.session.coupon = {
      couponId: coupon._id.toString(),
      code: coupon.code,
      discount,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
    };

    req.session.save((err) => {
      if (err) console.error("Error saving session coupon:", err);
    });

    const deliveryCharge = 50;
    const finalTotal = Math.max(0, subtotal - discount + deliveryCharge);

    return res.status(200).json({
      success: true,
      message: `Coupon "${coupon.code}" applied! You saved ₹${discount.toFixed(2)}.`,
      coupon: {
        code: coupon.code,
        discount,
        subtotal,
        finalTotal,
      },
    });
  } catch (error) {
    console.error("Error applying coupon:", error);
    return res.status(500).json({ success: false, message: "Failed to apply coupon. Please try again." });
  }
};

// Remove Coupon
const removeCoupon = async (req, res) => {
  try {
    delete req.session.coupon;
    req.session.save((err) => {
      if (err) console.error("Error clearing session coupon:", err);
    });

    const userId = req.session.user;
    let subtotal = 0;
    if (userId) {
      subtotal = await getCartSubtotal(userId);
    }
    const deliveryCharge = 50;
    const total = subtotal + deliveryCharge;

    return res.status(200).json({
      success: true,
      message: "Coupon removed successfully.",
      subtotal,
      total,
    });
  } catch (error) {
    console.error("Error removing coupon:", error);
    return res.status(500).json({ success: false, message: "Failed to remove coupon." });
  }
};

// Get Available Coupons for User
const getAvailableCoupons = async (req, res) => {
  try {
    const userId = req.session.user;
    const now = new Date();

    const coupons = await Coupon.find({
      isActive: true,
      expiryDate: { $gte: now },
    })
      .sort({ createdAt: -1 })
      .lean();

    // Filter by usage limit and per-user limit
    const available = coupons.filter((c) => {
      if (c.usageLimit !== null && c.usedCount >= c.usageLimit) return false;
      if (userId && c.usedBy) {
        const count = c.usedBy.filter(
          (u) => u.userId && u.userId.toString() === userId.toString()
        ).length;
        if (count >= (c.perUserLimit || 1)) return false;
      }
      return true;
    });

    return res.status(200).json({
      success: true,
      coupons: available.map((c) => ({
        _id: c._id,
        code: c.code,
        discountType: c.discountType,
        discountValue: c.discountValue,
        minOrderAmount: c.minOrderAmount || 0,
        maxDiscount: c.maxDiscount || null,
        description: c.description || "",
        expiryDate: c.expiryDate,
      })),
    });
  } catch (error) {
    console.error("Error fetching available coupons:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch coupons." });
  }
};

module.exports = {
  applyCoupon,
  removeCoupon,
  getAvailableCoupons,
  getCartSubtotal,
};
