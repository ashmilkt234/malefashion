const mongoose = require('mongoose');
const orderSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  orderID: { type: String, unique: true },
  items: [{
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    quantity: Number,
    price: Number,
    size: { type: String, default: 'M' },
    status: {
      type: String,
      enum: ['Pending', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'],
      default: 'Pending'
    },
    // New fields for admin approval flow
    cancelStatus: {
      type: String,
      enum: ['None', 'Requested', 'Approved', 'Rejected'],
      default: 'None'
    },
    returnStatus: {
      type: String,
      enum: ["None", "Requested", "Approved", "Rejected", "Returned"],
      default: "None"
    },
    returnReason: { type: String, default: "" }
  }],
  address:{
    name:String,
    phone:String,
    address_line:String,
    city:String,  
    state:String,
    pincode:String,
  },
  subtotal:Number,
  deliveryCharge:Number,
  tax:Number,
  totalAmount:Number,
  couponCode: { type: String, default: "" },
  couponDiscount: { type: Number, default: 0 },
  paymentMethod:String,
  paymentStatus: {
    type: String,
    enum: ["Pending", "Paid", "Failed"],
    default: "Pending"
  },
  razorpayOrderId: String,
  razorpayPaymentId: String,
  status: {
    type: String,
    enum: ['Pending', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'],
    default: 'Pending'
  },
  returnStatus:{
    type:String,
    enum:["None","Requested","Approved","Rejected","Returned"],
    default:"None"
  },
  returnReason: {
    type: String,
    default: ""
  },
  returnImage: {   
    type: String,
    default: ""
  },
  returnRequestedAt: {   
    type: Date
  },
  refundStatus: {   
    type: String,
    enum: ["Pending", "Processed", "Failed", "Not Required"],
    default: "Not Required"
  },
  statusHistory: [{
    status: { type: String, required: true },
    date: { type: Date, default: Date.now },
    comment: { type: String, default: "" }
  }],
  cancelReason: String,

}, { timestamps: true });

orderSchema.pre('save',async function(next){
  if(this.isNew){
    const Counter=require("./counterSchema")
    const counter=await Counter.findOneAndUpdate({name:'order'},{$inc:{seq:1}},{upsert:true,new:true})
    const year = new Date().getFullYear();
    this.orderID = `ORD${year}${String(counter.seq).padStart(6, '0')}`;
    if (!this.statusHistory || this.statusHistory.length === 0) {
      this.statusHistory = [{
        status: this.status || 'Pending',
        date: new Date(),
        comment: 'Order placed successfully'
      }];
    }
  }
  next();
});

module.exports = mongoose.model('Order', orderSchema);
