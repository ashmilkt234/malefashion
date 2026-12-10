const Coupon = require("../../models/couponSchema");

// Load coupon list with pagination and search
const loadCoupons = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 8;
    const skip = (page - 1) * limit;
    const searchQuery = (req.query.search || "").trim();

    const filter = {};
    if (searchQuery) {
      filter.code = { $regex: searchQuery, $options: "i" };
    }

    const totalCoupons = await Coupon.countDocuments(filter);
    const totalPages = Math.ceil(totalCoupons / limit) || 1;

    const coupons = await Coupon.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const now = new Date();
    // Add computed status
    const formattedCoupons = coupons.map((c) => {
      const isExpired = new Date(c.expiryDate) < now;
      let statusText = "Active";
      let statusClass = "bg-success";

      if (isExpired) {
        statusText = "Expired";
        statusClass = "bg-secondary";
      } else if (!c.isActive) {
        statusText = "Inactive";
        statusClass = "bg-danger";
      }

      return {
        ...c,
        isExpired,
        statusText,
        statusClass,
      };
    });

    res.render("admin/coupons", {
      coupons: formattedCoupons,
      currentPage: page,
      totalPages,
      totalCoupons,
      searchQuery,
      title: "Coupons Management",
    });
  } catch (error) {
    console.error("Error loading coupons:", error);
    res.status(500).render("admin/pageerror", { message: "Failed to load coupons" });
  }
};

// Render Add Coupon Page
const loadAddCoupon = async (req, res) => {
  try {
    res.render("admin/addCoupon", { title: "Add Coupon" });
  } catch (error) {
    console.error("Error loading add coupon page:", error);
    res.status(500).render("admin/pageerror", { message: "Server error" });
  }
};

// Handle Add Coupon POST
const addCoupon = async (req, res) => {
  try {
    let {
      code,
      discountType,
      discountValue,
      minOrderAmount,
      maxDiscount,
      usageLimit,
      perUserLimit,
      expiryDate,
      startDate,
      description,
      isActive,
    } = req.body;

    code = (code || "").trim().toUpperCase();

    // Validation
    if (!code || code.length < 3) {
      return res.status(400).json({
        success: false,
        message: "Coupon code must be at least 3 characters long.",
      });
    }

    if (!/^[A-Z0-9_-]+$/.test(code)) {
      return res.status(400).json({
        success: false,
        message: "Coupon code can only contain letters, numbers, hyphens, and underscores.",
      });
    }

    // Check duplicate
    const existing = await Coupon.findOne({ code });
    if (existing) {
      return res.status(400).json({
        success: false,
        message: "A coupon with this code already exists.",
      });
    }

    if (!["percentage", "flat"].includes(discountType)) {
      return res.status(400).json({
        success: false,
        message: "Invalid discount type. Must be 'percentage' or 'flat'.",
      });
    }

    discountValue = parseFloat(discountValue);
    if (isNaN(discountValue) || discountValue <= 0) {
      return res.status(400).json({
        success: false,
        message: "Discount value must be a positive number.",
      });
    }

    if (discountType === "percentage" && (discountValue <= 0 || discountValue > 90)) {
      return res.status(400).json({
        success: false,
        message: "Percentage discount must be between 1% and 90%.",
      });
    }

    minOrderAmount = minOrderAmount ? parseFloat(minOrderAmount) : 0;
    if (isNaN(minOrderAmount) || minOrderAmount < 0) {
      return res.status(400).json({
        success: false,
        message: "Minimum order amount cannot be negative.",
      });
    }

    if (discountType === "flat" && discountValue > minOrderAmount && minOrderAmount > 0) {
      return res.status(400).json({
        success: false,
        message: "Flat discount cannot exceed the minimum order amount.",
      });
    }

    maxDiscount = maxDiscount ? parseFloat(maxDiscount) : null;
    if (maxDiscount !== null && (isNaN(maxDiscount) || maxDiscount < 0)) {
      return res.status(400).json({
        success: false,
        message: "Maximum discount cap cannot be negative.",
      });
    }

    if (!expiryDate) {
      return res.status(400).json({
        success: false,
        message: "Expiry date is required.",
      });
    }

    const expDateObj = new Date(expiryDate);
    if (isNaN(expDateObj.getTime())) {
      return res.status(400).json({
        success: false,
        message: "Invalid expiry date.",
      });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (expDateObj < today) {
      return res.status(400).json({
        success: false,
        message: "Expiry date cannot be in the past.",
      });
    }

    usageLimit = usageLimit ? parseInt(usageLimit, 10) : null;
    if (usageLimit !== null && (isNaN(usageLimit) || usageLimit < 1)) {
      return res.status(400).json({
        success: false,
        message: "Total usage limit must be at least 1 or left empty for unlimited.",
      });
    }

    perUserLimit = perUserLimit ? parseInt(perUserLimit, 10) : 1;
    if (isNaN(perUserLimit) || perUserLimit < 1) {
      return res.status(400).json({
        success: false,
        message: "Per-user limit must be at least 1.",
      });
    }

    const newCoupon = new Coupon({
      code,
      discountType,
      discountValue,
      minOrderAmount,
      maxDiscount: discountType === "percentage" ? maxDiscount : null,
      usageLimit,
      perUserLimit,
      startDate: startDate ? new Date(startDate) : new Date(),
      expiryDate: expDateObj,
      description: (description || "").trim(),
      isActive: isActive !== undefined ? Boolean(isActive) : true,
    });

    await newCoupon.save();

    return res.status(201).json({
      success: true,
      message: "Coupon created successfully!",
      couponId: newCoupon._id,
    });
  } catch (error) {
    console.error("Error creating coupon:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to create coupon. Please try again.",
    });
  }
};

// Render Edit Coupon Page
const loadEditCoupon = async (req, res) => {
  try {
    const couponId = req.params.id;
    const coupon = await Coupon.findById(couponId).lean();

    if (!coupon) {
      return res.status(404).render("admin/pageerror", { message: "Coupon not found" });
    }

    // Format dates for HTML date input: YYYY-MM-DD
    const formatDate = (d) => {
      if (!d) return "";
      const date = new Date(d);
      return date.toISOString().split("T")[0];
    };

    res.render("admin/editCoupon", {
      coupon: {
        ...coupon,
        expiryDateFormatted: formatDate(coupon.expiryDate),
        startDateFormatted: formatDate(coupon.startDate),
      },
      title: "Edit Coupon",
    });
  } catch (error) {
    console.error("Error loading edit coupon page:", error);
    res.status(500).render("admin/pageerror", { message: "Server error" });
  }
};

// Handle Edit Coupon POST
const editCoupon = async (req, res) => {
  try {
    const couponId = req.params.id;
    let {
      code,
      discountType,
      discountValue,
      minOrderAmount,
      maxDiscount,
      usageLimit,
      perUserLimit,
      expiryDate,
      startDate,
      description,
      isActive,
    } = req.body;

    const coupon = await Coupon.findById(couponId);
    if (!coupon) {
      return res.status(404).json({ success: false, message: "Coupon not found" });
    }

    code = (code || "").trim().toUpperCase();

    if (!code || code.length < 3) {
      return res.status(400).json({
        success: false,
        message: "Coupon code must be at least 3 characters long.",
      });
    }

    if (!/^[A-Z0-9_-]+$/.test(code)) {
      return res.status(400).json({
        success: false,
        message: "Coupon code can only contain letters, numbers, hyphens, and underscores.",
      });
    }

    // Check duplicate if code changed
    if (code !== coupon.code) {
      const existing = await Coupon.findOne({ code, _id: { $ne: couponId } });
      if (existing) {
        return res.status(400).json({
          success: false,
          message: "Another coupon with this code already exists.",
        });
      }
    }

    if (!["percentage", "flat"].includes(discountType)) {
      return res.status(400).json({
        success: false,
        message: "Invalid discount type. Must be 'percentage' or 'flat'.",
      });
    }

    discountValue = parseFloat(discountValue);
    if (isNaN(discountValue) || discountValue <= 0) {
      return res.status(400).json({
        success: false,
        message: "Discount value must be a positive number.",
      });
    }

    if (discountType === "percentage" && (discountValue <= 0 || discountValue > 90)) {
      return res.status(400).json({
        success: false,
        message: "Percentage discount must be between 1% and 90%.",
      });
    }

    minOrderAmount = minOrderAmount ? parseFloat(minOrderAmount) : 0;
    if (isNaN(minOrderAmount) || minOrderAmount < 0) {
      return res.status(400).json({
        success: false,
        message: "Minimum order amount cannot be negative.",
      });
    }

    if (discountType === "flat" && discountValue > minOrderAmount && minOrderAmount > 0) {
      return res.status(400).json({
        success: false,
        message: "Flat discount cannot exceed the minimum order amount.",
      });
    }

    maxDiscount = maxDiscount ? parseFloat(maxDiscount) : null;
    if (maxDiscount !== null && (isNaN(maxDiscount) || maxDiscount < 0)) {
      return res.status(400).json({
        success: false,
        message: "Maximum discount cap cannot be negative.",
      });
    }

    if (!expiryDate) {
      return res.status(400).json({
        success: false,
        message: "Expiry date is required.",
      });
    }

    const expDateObj = new Date(expiryDate);
    if (isNaN(expDateObj.getTime())) {
      return res.status(400).json({
        success: false,
        message: "Invalid expiry date.",
      });
    }

    usageLimit = usageLimit ? parseInt(usageLimit, 10) : null;
    if (usageLimit !== null && (isNaN(usageLimit) || usageLimit < 1)) {
      return res.status(400).json({
        success: false,
        message: "Total usage limit must be at least 1 or left empty for unlimited.",
      });
    }

    perUserLimit = perUserLimit ? parseInt(perUserLimit, 10) : 1;
    if (isNaN(perUserLimit) || perUserLimit < 1) {
      return res.status(400).json({
        success: false,
        message: "Per-user limit must be at least 1.",
      });
    }

    coupon.code = code;
    coupon.discountType = discountType;
    coupon.discountValue = discountValue;
    coupon.minOrderAmount = minOrderAmount;
    coupon.maxDiscount = discountType === "percentage" ? maxDiscount : null;
    coupon.usageLimit = usageLimit;
    coupon.perUserLimit = perUserLimit;
    if (startDate) coupon.startDate = new Date(startDate);
    coupon.expiryDate = expDateObj;
    coupon.description = (description || "").trim();
    if (isActive !== undefined) coupon.isActive = Boolean(isActive);

    await coupon.save();

    return res.status(200).json({
      success: true,
      message: "Coupon updated successfully!",
    });
  } catch (error) {
    console.error("Error updating coupon:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update coupon.",
    });
  }
};

// Toggle Coupon Active/Inactive status
const toggleCoupon = async (req, res) => {
  try {
    const couponId = req.params.id;
    const coupon = await Coupon.findById(couponId);

    if (!coupon) {
      return res.status(404).json({ success: false, message: "Coupon not found" });
    }

    coupon.isActive = !coupon.isActive;
    await coupon.save();

    return res.status(200).json({
      success: true,
      message: `Coupon is now ${coupon.isActive ? "Active" : "Inactive"}.`,
      isActive: coupon.isActive,
    });
  } catch (error) {
    console.error("Error toggling coupon status:", error);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

// Delete Coupon
const deleteCoupon = async (req, res) => {
  try {
    const couponId = req.params.id;
    const deleted = await Coupon.findByIdAndDelete(couponId);

    if (!deleted) {
      return res.status(404).json({ success: false, message: "Coupon not found" });
    }

    return res.status(404).json({
      success: true,
      message: "Coupon deleted successfully!",
    });
  } catch (error) {
    console.error("Error deleting coupon:", error);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

module.exports = {
  loadCoupons,
  loadAddCoupon,
  addCoupon,
  loadEditCoupon,
  editCoupon,
  toggleCoupon,
  deleteCoupon,
};
