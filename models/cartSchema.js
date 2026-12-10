const mongoose = require("mongoose");

const cartSchema = new mongoose.Schema({
  user_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  items: [
    {
      product_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
        required: true
      },
      size: {
        type: String,
        enum: ["S", "M", "L", "XL", "XXL", "Small", "Medium", "Large"],
        default: "M"
      },
      price: {
        type: Number
      },
      quantity: {
        type: Number,
        default: 1,
        min: 1
      }
    }
  ]
}, { timestamps: true });

const Cart = mongoose.model("Cart", cartSchema);
module.exports = Cart;
