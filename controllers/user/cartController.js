const Cart = require("../../models/cartSchema.js");
const Product = require("../../models/productSchema.js");
const Wishlist = require("../../models/wishlistSchema.js");

const maxQty = 5;

// Normalize size strings (e.g. "Small", "small", "S" -> "S", "Medium" -> "M", "Large" -> "L")
const normalizeSize = (size) => {
  if (!size) return "M";
  const s = size.toString().trim();
  const lower = s.toLowerCase();
  if (lower === "small") return "S";
  if (lower === "medium") return "M";
  if (lower === "large") return "L";
  return s.toUpperCase();
};

// Calculate size-adjusted price: S is base price, M is +10, L is +20, or custom variant price
const getVariantPrice = (product, size, userSuppliedPrice) => {
  if (userSuppliedPrice && Number(userSuppliedPrice) > 0) {
    return Number(userSuppliedPrice);
  }
  const basePrice = product.salesPrice || 0;
  if (product.variants && product.variants.length > 0) {
    const v = product.variants.find(item => item.size === size);
    if (v && v.price && v.price > 0) {
      return v.price;
    }
  }
  if (size === "M") return basePrice + 10;
  if (size === "L") return basePrice + 20;
  if (size === "XL") return basePrice + 30;
  if (size === "XXL") return basePrice + 40;
  return basePrice;
};

const loadCart = async (req, res) => {
  try {
    if (!req.session.user) {
      return res.redirect("/login");
    }

    let cart = await Cart.findOne({ user_id: req.session.user }).populate("items.product_id");
    if (!cart) {
      cart = { items: [] };
    }

    let subtotal = 0;
    cart.items.forEach(item => {
      const product = item.product_id;
      if (product && !product.isDeleted && !product.isBlocked) {
        const itemPrice = (item.price && item.price > 0) ? item.price : product.salesPrice;
        subtotal += itemPrice * item.quantity;
      }
    });

    res.render("user/cart", {
      cart,
      subtotal,
      currentPage: "cart"
    });
  } catch (error) {
    console.error("load cart error", error);
    res.status(500).send("Server Error");
  }
};

const addToCart = async (req, res) => {
  try {
    if (!req.session.user) {
      return res.status(401).json({ success: false, message: "Login required" });
    }
        console.log("Cart request body:", req.body);


    const userId = req.session.user;
    const { productId, quantity, size, price } = req.body;
    console.log(size)

    const qty = Number(quantity) || 1;
    if (qty <= 0) {
      return res.status(400).json({ success: false, message: "Invalid quantity" });
    }

    const chosenSize = normalizeSize(size);
    if (!["S", "M", "L", "XL", "XXL"].includes(chosenSize)) {
      return res.status(400).json({ success: false, message: "Please select a valid size (S, M, L, XL, XXL)" });
    }

    const product = await Product.findById(productId).populate("category");

    if (!product || product.isDeleted) {
      return res.status(400).json({ success: false, message: "Product not available" });
    }

    if (product.isBlocked || (product.category && !product.category.isListed)) {
      return res.status(400).json({ success: false, message: "Product unavailable" });
    }

    // Determine available stock: from variant if product has variants, otherwise total product quantity
    let availableStock = product.quantity;
    if (product.variants && product.variants.length > 0) {
      const variant = product.variants.find(v => v.size === chosenSize);
      if (variant) {
        availableStock = variant.stock;
      }
    }

    if (availableStock <= 0) {
      return res.status(400).json({ success: false, message: `Size ${chosenSize} is currently out of stock` });
    }

    if (qty > availableStock) {
      return res.status(400).json({ success: false, message: `Only ${availableStock} item(s) available in size ${chosenSize}` });
    }

    if (qty > maxQty) {
      return res.status(400).json({ success: false, message: "Max 5 per product" });
    }

    // Compute unit price for the chosen size
    const unitPrice = getVariantPrice(product, chosenSize, price);

    let cart = await Cart.findOne({ user_id: userId });

    if (!cart) {
      cart = new Cart({
        user_id: userId,
        items: [
          {
            product_id: productId,
            size: chosenSize,
            price: unitPrice,
            quantity: qty
          }
        ]
      });
    } else {
      // Find item with same product_id AND same size
      const itemsIndex = cart.items.findIndex(
        item => item.product_id.toString() === productId && (item.size || "M") === chosenSize
      );

      if (itemsIndex > -1) {
        const newQty = cart.items[itemsIndex].quantity + qty;

        if (newQty > maxQty) {
          return res.status(400).json({ success: false, message: "Max 5 allowed per item in cart" });
        }

        if (newQty > availableStock) {
          return res.status(400).json({ success: false, message: `Stock limit reached: only ${availableStock} in size ${chosenSize}` });
        }

        cart.items[itemsIndex].quantity = newQty;
        cart.items[itemsIndex].price = unitPrice;
      } else {
        cart.items.push({
          product_id: productId,
          size: chosenSize,
          price: unitPrice,
          quantity: qty
        });
      }
    }

    await cart.save();

    await Wishlist.updateOne(
      { user_id: userId },
      { $pull: { items: { product_id: productId } } }
    );

    const updatedCartCount = cart.items.reduce((acc, item) => acc + item.quantity, 0);
    return res.status(200).json({
      success: true,
      cartCount: updatedCartCount,
      message: `Added size ${chosenSize} (₹${unitPrice}) to cart successfully!`
    });
  } catch (error) {
    console.error("Add to cart error:", error);
    return res.status(500).json({ success: false, message: "Failed to add product to cart" });
  }
};

const removeFromCart = async (req, res) => {
  try {
    const userId = req.session.user;
    const { productId, size, itemId } = req.body;

    let cart = await Cart.findOne({ user_id: userId });
    if (!cart) return res.status(404).json({ success: false, message: "Cart not found" });

    if (itemId) {
      cart.items = cart.items.filter(item => item._id.toString() !== itemId);
    } else if (productId && size) {
      cart.items = cart.items.filter(
        item => !(item.product_id.toString() === productId && (item.size || "M") === size)
      );
    } else if (productId) {
      cart.items = cart.items.filter(item => item.product_id.toString() !== productId);
    }

    await cart.save();
    return res.status(500).json({ success: true });
  } catch (error) {
    console.error("Remove from cart error:", error);
    return res.status(500).json({ success: false, message: "Failed to remove item" });
  }
};

const updateCartQuantity = async (req, res) => {
  try {
    const { productId, size, itemId, action } = req.body;
    const userId = req.session.user;

    let cart = await Cart.findOne({ user_id: userId });
    if (!cart) return res.status(404).json({ success: false, message: "Cart not found" });

    let item;
    if (itemId) {
      item = cart.items.find(i => i._id.toString() === itemId);
    } else if (productId && size) {
      item = cart.items.find(i => i.product_id.toString() === productId && (i.size || "M") === size);
    } else if (productId) {
      item = cart.items.find(i => i.product_id.toString() === productId);
    }

    if (!item) return res.status(404).json({ success: false, message: "Item not found in cart" });

    const product = await Product.findById(item.product_id);
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });

    let availableStock = product.quantity;
    if (product.variants && product.variants.length > 0) {
      const variant = product.variants.find(v => v.size === (item.size || "M"));
      if (variant) {
        availableStock = variant.stock;
      }
    }

    if (action === "inc") {
      if (item.quantity >= availableStock) {
        return res.status(400).json({ success: false, message: `Only ${availableStock} available in size ${item.size || 'M'}` });
      }
      if (item.quantity >= maxQty) {
        return res.status(400).json({ success: false, message: `Max ${maxQty} allowed` });
      }
      item.quantity += 1;
    } else if (action === "dec" && item.quantity > 1) {
      item.quantity -= 1;
    }

    await cart.save();
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("update cart qty error", error);
    return res.status(500).json({ success: false, message: "Error updating quantity" });
  }
};

module.exports = {
  loadCart,
  addToCart,
  removeFromCart,
  updateCartQuantity
};
