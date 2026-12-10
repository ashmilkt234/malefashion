const Address = require("../../models/addressSchema");
const User = require("../../models/userSchema");
const { validateAddressInput, INDIAN_STATES } = require("../../utils/addressValidation");

const getAddress = async (req, res) => {
  try {
    if (!req.user || !req.user._id) {
      console.log("User not authenticated");
      return res.redirect("/login");
    }

    const addresses = await Address.find({ user_id: req.user._id }).sort({ is_default: -1, createdAt: -1 });

    res.render("user/address", {
      addresses: addresses,
      user: req.user,
      indianStates: INDIAN_STATES
    });
  } catch (error) {
    console.log("address error", error);
    res.status(500).send("Error loading address: " + error.message);
  }
};

const loadAddress = async (req, res) => {
  try {
    if (!req.session.user) {
      return res.redirect("/login");
    }
    const userData = await User.findById(req.session.user).lean();
    if (!userData) {
      return res.redirect("/login");
    }
    const addresses = await Address.find({
      user_id: req.session.user
    }).sort({ is_default: -1, createdAt: -1 }).lean();

    res.render("user/address", {
      currentPage: "address",
      user: userData,
      addresses: addresses,
      indianStates: INDIAN_STATES
    });
  } catch (error) {
    console.log("Load address error:", error);
    res.status(500).send("Server Error");
  }
};

// Add new delivery address with comprehensive server-side validation
const addAddress = async (req, res) => {
  try {
    const userId = req.session.user;
    const isJson = req.xhr || (req.headers.accept && req.headers.accept.includes("json"));

    if (!userId) {
      if (isJson) {
        return res.status(401).json({ success: false, message: "Please log in to continue." });
      }
      return res.redirect("/login");
    }

    // Server-side validation and sanitization
    const validation = validateAddressInput(req.body);

    if (!validation.isValid) {
      const firstErrorMessage = Object.values(validation.errors)[0];
      if (isJson) {
        return res.status(400).json({
          success: false,
          message: firstErrorMessage,
          errors: validation.errors
        });
      }
      return res.redirect("/address?error=" + encodeURIComponent(firstErrorMessage));
    }

    const sanitized = validation.sanitized;

    // Check existing address count for this user
    const existingCount = await Address.countDocuments({ user_id: userId });

    // Explicit field assignment to prevent mass assignment vulnerability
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
      is_default: existingCount === 0 // First address is automatically default
    });

    if (isJson) {
      return res.status(201).json({
        success: true,
        message: "Address added successfully!",
        address: newAddress
      });
    }

    return res.redirect("/address?success=1");
  } catch (error) {
    console.error("Add address error:", error);
    const isJson = req.xhr || (req.headers.accept && req.headers.accept.includes("json"));
    const msg = error.name === "ValidationError"
      ? Object.values(error.errors).map((e) => e.message).join(", ")
      : "Failed to save address. Please try again.";

    if (isJson) {
      return res.status(400).json({ success: false, message: msg });
    }
    return res.redirect("/address?error=" + encodeURIComponent(msg));
  }
};

// Edit Address Page
const editAddressPage = async (req, res) => {
  try {
    if (!req.session.user) return res.redirect("/login");
    const userData = await User.findById(req.session.user).lean();
    if (!userData) return res.redirect("/login");

    const address = await Address.findOne({
      _id: req.params.id,
      user_id: req.session.user
    }).lean();

    if (!address) {
      return res.redirect("/address");
    }

    res.render("user/editAddress", {
      address,
      currentPage: "address",
      user: userData,
      indianStates: INDIAN_STATES
    });
  } catch (error) {
    console.log("Edit address page error", error);
    res.status(500).send("Server Error");
  }
};

// Update Address with server-side validation
const updateAddress = async (req, res) => {
  try {
    const userId = req.session.user;
    if (!userId) return res.redirect("/login");

    const addressId = req.params.id;
    const isJson = req.xhr || (req.headers.accept && req.headers.accept.includes("json"));

    // Verify address exists and belongs to current user
    const existingAddress = await Address.findOne({ _id: addressId, user_id: userId });
    if (!existingAddress) {
      if (isJson) {
        return res.status(404).json({ success: false, message: "Address not found or unauthorized." });
      }
      return res.redirect("/address?error=notfound");
    }

    // Validate inputs
    const validation = validateAddressInput(req.body);
    if (!validation.isValid) {
      const firstErrorMessage = Object.values(validation.errors)[0];
      if (isJson) {
        return res.status(400).json({
          success: false,
          message: firstErrorMessage,
          errors: validation.errors
        });
      }
      return res.redirect(`/address/edit/${addressId}?error=${encodeURIComponent(firstErrorMessage)}`);
    }

    const sanitized = validation.sanitized;

    // Explicitly update only sanitized whitelist fields
    await Address.findOneAndUpdate(
      { _id: addressId, user_id: userId },
      {
        $set: {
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
          alternate_phone: sanitized.alternate_phone
        }
      },
      { new: true, runValidators: true }
    );

    if (isJson) {
      return res.status(500).json({ success: true, message: "Address updated successfully!" });
    }
    return res.redirect("/address?updated=true");
  } catch (error) {
    console.error("Update address error", error);
    const isJson = req.xhr || (req.headers.accept && req.headers.accept.includes("json"));
    if (isJson) {
      return res.status(500).json({ success: false, message: "Server error updating address." });
    }
    return res.redirect("/address?updated=false");
  }
};

// Delete Address
const deleteAddress = async (req, res) => {
  try {
    const addressId = req.params.id;
    const userId = req.session.user;

    if (!userId) {
      return res.redirect("/login");
    }

    if (!addressId) {
      return res.redirect("/address?error=badid");
    }

    const address = await Address.findOne({
      _id: addressId,
      user_id: userId
    });

    if (!address) {
      return res.redirect("/address?error=notfound");
    }

    if (address.is_default) {
      const anotherDefault = await Address.findOne({
        user_id: userId,
        _id: { $ne: addressId },
        is_default: true
      });

      if (!anotherDefault) {
        // Try promoting another address to default if available
        const otherAddress = await Address.findOne({
          user_id: userId,
          _id: { $ne: addressId }
        });

        if (otherAddress) {
          otherAddress.is_default = true;
          await otherAddress.save();
        }
      }
    }

    await Address.deleteOne({ _id: addressId, user_id: userId });
    return res.redirect("/address?deleted=true");
  } catch (error) {
    console.error("DELETE ADDRESS FAILED:", error.stack || error.message);
    return res.redirect("/address?error=server");
  }
};

// Set Default Address
const setDefaultAddress = async (req, res) => {
  try {
    const userId = req.session.user;
    const addressId = req.params.id;

    if (!userId) {
      return res.redirect("/login");
    }

    // Verify ownership
    const address = await Address.findOne({ _id: addressId, user_id: userId });
    if (!address) {
      return res.redirect("/address?error=notfound");
    }

    // Unset all defaults for this user, then set selected
    await Address.updateMany({ user_id: userId }, { $set: { is_default: false } });
    await Address.findOneAndUpdate({ _id: addressId, user_id: userId }, { $set: { is_default: true } });

    return res.redirect("/address");
  } catch (error) {
    console.error("set default address error:", error);
    return res.status(500).send("Server error");
  }
};

module.exports = {
  getAddress,
  loadAddress,
  addAddress,
  editAddressPage,
  updateAddress,
  deleteAddress,
  setDefaultAddress
};
