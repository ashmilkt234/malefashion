const mongoose = require("mongoose");
const { Schema } = mongoose;

const productSchema = new Schema(
  {
    productName: {
      type: String,
      required: true,
      trim: true,
      minlength: 3
    },

    description: {
      type: String,
      required: true,
      minlength: 10
    },

    category: {
      type: Schema.Types.ObjectId,
      ref: "Category",
      required: true
    },

    regularPrice: {
      type: Number,
      required: false,
      min: 0
    },

    salesPrice: {
      type: Number,
      required: true,
      min: 0
    },

    productOffer: {
      type: Number,
      default: 0
    },

    quantity: {
      type: Number,
      required: true,
      min: [0, "stock cannot be negative"]
    },

    productImage: {
      type: [String],
      required: true,
      validate: [arr => arr.length > 0, "At least one image required"]
    },

    isBlocked: {
      type: Boolean,
      default: false
    },

    isListed: {
      type: Boolean,
      default: true
    },

    variants: [
      {
        size: {
          type: String,
          enum: ["S", "M", "L", "XL", "XXL", "Small", "Medium", "Large"],
          required: true
        },
        stock: {
          type: Number,
          required: true,
          min: [0, "Variant stock cannot be negative"],
          default: 0
        },
        price: {
          type: Number,
          default: 0
        }
      }
    ],

    status: {
      type: String,
      enum: ["Available", "Out of Stock", "Discontinued"],
      default: "Available"
    },

    isDeleted: {
      type: Boolean,
      default: false
    },

    deletedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("Product", productSchema);
