const mongoose = require("mongoose");
const { Schema } = mongoose;
const { INDIAN_STATES } = require("../utils/addressValidation");

const addressSchema = new Schema(
  {
    user_id: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "User ID is required"]
    },
    name: {
      type: String,
      required: [true, "Full name is required"],
      trim: true,
      minlength: [3, "Full name must be at least 3 characters"],
      maxlength: [50, "Full name cannot exceed 50 characters"],
      match: [/^[A-Za-z\s]+$/, "Full name can only contain letters and spaces"]
    },
    phone: {
      type: String,
      required: [true, "Mobile number is required"],
      trim: true,
      match: [/^[6-9]\d{9}$/, "Please enter a valid 10-digit Indian mobile number"]
    },
    house_name: {
      type: String,
      trim: true,
      default: ""
    },
    street: {
      type: String,
      trim: true,
      default: ""
    },
    address_line: {
      type: String,
      required: [true, "Address line is required"],
      trim: true
    },
    landmark: {
      type: String,
      trim: true,
      maxlength: [100, "Landmark cannot exceed 100 characters"],
      default: ""
    },
    city: {
      type: String,
      required: [true, "City is required"],
      trim: true,
      minlength: [2, "City must be at least 2 characters"],
      maxlength: [50, "City cannot exceed 50 characters"]
    },
    district: {
      type: String,
      required: [true, "District is required"],
      trim: true,
      minlength: [2, "District must be at least 2 characters"],
      maxlength: [50, "District cannot exceed 50 characters"]
    },
    state: {
      type: String,
      required: [true, "State is required"],
      trim: true,
      enum: {
        values: INDIAN_STATES,
        message: "{VALUE} is not a valid Indian state or union territory"
      }
    },
    pincode: {
      type: String,
      required: [true, "PIN code is required"],
      trim: true,
      match: [/^[1-9]\d{5}$/, "PIN code must be a valid 6-digit number not starting with 0"]
    },
    country: {
      type: String,
      trim: true,
      default: "India"
    },
    alternate_phone: {
      type: String,
      trim: true,
      default: ""
    },
    is_default: {
      type: Boolean,
      default: false
    }
  },
  { timestamps: true }
);

const Address = mongoose.model("Address", addressSchema);
module.exports = Address;
