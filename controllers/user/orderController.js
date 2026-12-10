const Order = require("../../models/orderSchema");
const Product = require("../../models/productSchema");
const { creditWallet } = require("./walletController");
let PDFDocument;
try {
  PDFDocument = require('pdfkit');
} catch (e) {
  PDFDocument = null;
}

const listOrder = async (req, res) => {
  try {
    const userId = req.session.user;
    if (!userId) return res.redirect("/login");

    const page = parseInt(req.query.page) || 1;
    const limit = 5;
    const skip = (page - 1) * limit;
    const search = req.query.search?.trim() || "";
    let query = { userId };

    if (search) {
      query.orderID = { $regex: search, $options: "i" };
    }

    const totalOrders = await Order.countDocuments(query);
    const orders = await Order.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("items.productId", "productName productImage")
      .lean();

    // Safe cleanup
    orders.forEach(order => {
      if (Array.isArray(order.items)) {
        order.items = order.items.filter(item => item?.productId != null);
      }
    });

    const totalPages = Math.ceil(totalOrders / limit);
console.log("Search:", search);
    res.render("user/order", {
      orders,
      search,
      title: "My Orders",
      currentPage: page,
      totalPages    
      
    });

  } catch (error) {
    console.error('List orders error:', error);
    res.redirect('/cart?error=server');
  }
};

const orderDetail=async(req,res)=>{
    try {
        const order=await Order.findOne({_id:req.params.id,userId:req.session.user}).populate("items.productId").lean()
        if(!order) return res.redirect("/orders?error=notfound")
            res.render("user/order-detail",{order,title:"Order Detail"})
    } catch (error) {
        console.error('Order detail error:', error);
    res.redirect('/orders?error=server');
    }
}

const cancelOrder = async (req, res) => {
  try {
    const order = await Order.findOne({
      _id: req.params.id,
      userId: req.session.user
    });

    if (!order) {
      return res.status(404).json({ success:false, message:"Order not found" });
    }

    if (["Cancelled","Delivered","Returned"].includes(order.status)) {
      return res.status(400).json({ success:false, message:"Order cannot be cancelled" });
    }

    order.cancelReason = req.body.reason || "";
    order.status = "Cancelled";
    if (!order.statusHistory) order.statusHistory = [];
    order.statusHistory.push({
      status: "Cancelled",
      date: new Date(),
      comment: order.cancelReason || "Cancelled by user"
    });

    let refundAmount = 0;

    // restore stock for all active items
    for (let item of order.items) {
      if (item.status !== "Cancelled") {
        await Product.findByIdAndUpdate(
          item.productId,
          { $inc: { quantity: item.quantity } }
        );
        refundAmount += (item.price * item.quantity);
        item.status = "Cancelled";
      }
    }

    // Process refund if online payment (not COD)
    if (order.paymentMethod && order.paymentMethod.toLowerCase() !== "cod" && order.paymentStatus === "Paid") {
      const totalRefund = order.totalAmount || (refundAmount * 1.05 + 50);
      await creditWallet(
        order.userId,
        totalRefund,
        `Refund for cancelled order #${order.orderID}`,
        order._id,
        order.orderID
      );
    }

    await order.save();

    res.status(200).json({
      success:true,
      message:"Order cancelled successfully"
    });

  } catch (error) {
    console.log("Cancel order error:", error);
    res.status(500).json({ success:false, message: "Something went wrong" });
  }
};


const cancelItem=async(req,res)=>{
  try {
    const{itemId}=req.body;
    if(!itemId){
      return res.status(400).json({success:false,message:"Item ID required"});
    }
    const order=await Order.findOne({
      _id:req.params.id,
      userId:req.session.user
    });
    if(!order){
      return res.status(404).json({success:false,message:"Order not found"});
    }
    if(["Cancelled","Delivered","Returned"].includes(order.status)){
      return res.status(404).json({success:false,message:"Order cannot be modified"});
    }
    const itemIndex=order.items.findIndex(i=>i._id.toString()===itemId);
    if(itemIndex===-1){
      return res.status(404).json({success:false,message:"Item not found"});
    }
    const item=order.items[itemIndex];
    if (item.status === "Cancelled") {
      return res.status(400).json({success:false,message:"Item is already cancelled"});
    }

    await Product.findByIdAndUpdate(item.productId,{
      $inc:{quantity:item.quantity}
    });

    // Mark status as Cancelled instead of splicing (Flipkart style)
    item.status = "Cancelled";

    // Recalculate order totals
    const activeItems = order.items.filter(i => i.status !== "Cancelled");
    order.subtotal = activeItems.reduce(
      (sum, i) => sum + i.price * i.quantity,
      0
    );

    order.tax = Math.round(order.subtotal * 0.05);
    order.totalAmount = Math.max(0, order.subtotal - (order.couponDiscount || 0) + order.deliveryCharge + order.tax);

    if (activeItems.length === 0) {
      order.status = "Cancelled";
    }

    // Process refund if online payment (not COD)
    if (order.paymentMethod && order.paymentMethod.toLowerCase() !== "cod" && order.paymentStatus === "Paid") {
      const itemRefund = (item.price * item.quantity) * 1.05; // including 5% tax
      await creditWallet(
        order.userId,
        itemRefund,
        `Refund for cancelled item in order #${order.orderID}`,
        order._id,
        order.orderID
      );
    }

    await order.save();

    return res.status(200).json({
      success: true,
      message: "Item cancelled successfully"
    });
  } catch (error) {
    console.error("Cancel item error:", error);
    return res.status(500).json({
      success: false,
      message: "Something went wrong"
    });
  }
};

const returnOrder = async (req, res) => {
    try {
        const order = await Order.findOne({ _id: req.params.id, userId: req.session.user });

        // Only Delivered orders can be returned
        if (!order || order.status !== "Delivered") {
            return res.status(400).json({ success: false, message: "Only delivered orders can be returned" });
        }

        // Prevent duplicate return requests
        if (order.returnStatus && order.returnStatus !== "None" && order.returnStatus !== "Rejected") {
            return res.status(400).json({ success: false, message: "A return request already exists for this order" });
        }

        // Reason is mandatory
        if (!req.body.reason || !req.body.reason.trim()) {
            return res.status(400).json({ success: false, message: "Please provide a return reason" });
        }

        // Save reason and set returnStatus to "Requested" — admin must approve
        order.returnStatus = "Requested";
        order.returnReason = req.body.reason.trim();
        order.returnRequestedAt = new Date();

        await order.save();
        res.status(500).json({ success: true, message: "Return request submitted. Awaiting admin approval." });
    } catch (error) {
        console.error("Return order error", error);
        res.status(500).json({ success: false, message: "Something went wrong" });
    }
}


const downloadInvoice = async (req, res) => {
  try {
    const order = await Order.findOne({
      _id: req.params.id,
      userId: req.session.user
    }).populate("items.productId");

    if (!order) return res.redirect("/orders?error=notfound");

    const subtotal = order.items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    const delivery = order.deliveryCharge || 50;
    const tax      = order.tax || 0;
    const total    = order.totalAmount || Math.max(0, subtotal - (order.couponDiscount || 0) + delivery + tax);

    const orderStatus  = order.status || "Pending";
    const paymentMethod = order.paymentMethod || "COD";

    if (!PDFDocument) {
      try {
        PDFDocument = require('pdfkit');
      } catch (err) {
        console.error("PDFKit is not installed. Please run: npm install pdfkit");
        return res.status(500).send("Invoice generation failed: pdfkit is not installed.");
      }
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename=Invoice_${order.orderID}.pdf`);

    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    doc.pipe(res);

    // Document styling variables
    const primaryColor = '#1a1a2e';
    const secondaryColor = '#8c8c8c';
    const tableHeaderBg = '#f3f4f6';
    const borderColor = '#e5e7eb';

    // --- Header Section ---
    doc.fillColor(primaryColor)
       .fontSize(28)
       .font('Helvetica-Bold')
       .text("Male Fashion", 50, 50);

    doc.fillColor(secondaryColor)
       .fontSize(10)
       .font('Helvetica')
       .text("Premium Menswear Label", 50, 85)
       .text("Kerala, India")
       .text("support@malefashion.com");

    // "INVOICE" Title
    doc.fillColor(primaryColor)
       .fontSize(24)
       .font('Helvetica-Bold')
       .text("INVOICE", 50, 50, { align: "right" });

    doc.fillColor(secondaryColor)
       .fontSize(10)
       .font('Helvetica')
       .text(`Invoice No: ${order.orderID}`, 50, 85, { align: "right" })
       .text(`Date: ${new Date(order.createdAt).toLocaleDateString()}`, { align: "right" })
       .text(`Payment: ${paymentMethod}`, { align: "right" });

    // Header Divider
    doc.moveTo(50, 130).lineTo(545, 130).strokeColor(borderColor).lineWidth(1).stroke();

    // --- Bill To Section ---
    doc.fillColor(primaryColor)
       .fontSize(12)
       .font('Helvetica-Bold')
       .text("Bill To:", 50, 150);

    doc.fillColor(secondaryColor)
       .fontSize(10)
       .font('Helvetica')
       .text(order.address?.name || "Customer", 50, 170)
       .text(order.address?.address_line || "", 50, 185)
       .text(`${order.address?.city || ""}, ${order.address?.state || ""} - ${order.address?.pincode || ""}`, 50, 200)
       .text(`Phone: ${order.address?.phone || "N/A"}`, 50, 215);

    // --- Order Details Section ---
    doc.fillColor(primaryColor)
       .fontSize(12)
       .font('Helvetica-Bold')
       .text("Order Information:", 350, 150);

    doc.fillColor(secondaryColor)
       .fontSize(10)
       .font('Helvetica')
       .text(`Order ID: ${order.orderID}`, 350, 170)
       .text(`Status: ${orderStatus}`, 350, 185);

    // --- Table Header ---
    const tableTop = 270;
    
    // Table Header Background
    doc.rect(50, tableTop - 10, 495, 30).fillColor(tableHeaderBg).fill();

    doc.fillColor(primaryColor)
       .fontSize(10)
       .font('Helvetica-Bold')
       .text("Item Details", 60, tableTop)
       .text("Qty", 300, tableTop, { width: 50, align: "center" })
       .text("Unit Price", 380, tableTop, { width: 70, align: "right" })
       .text("Amount", 460, tableTop, { width: 70, align: "right" });

    let position = tableTop + 35;

    // --- Table Items ---
    doc.font('Helvetica');
    order.items.forEach((item, i) => {
      const product = item.productId;
      const amount = item.price * item.quantity;
      
      const y = position + (i * 30);
      
      doc.fillColor(secondaryColor)
         .text(product?.productName || "Product", 60, y, { width: 230 })
         .text(item.quantity.toString(), 300, y, { width: 50, align: "center" })
         .text(`Rs. ${item.price.toLocaleString("en-IN")}`, 380, y, { width: 70, align: "right" })
         .text(`Rs. ${amount.toLocaleString("en-IN")}`, 460, y, { width: 70, align: "right" });

      // Item divider
      doc.moveTo(50, y + 20).lineTo(545, y + 20).strokeColor(borderColor).lineWidth(0.5).stroke();
    });

    // --- Totals Section ---
    const totalsTop = position + (order.items.length * 30) + 15;
    let currentY = totalsTop;

    doc.fillColor(primaryColor)
       .font('Helvetica')
       .text("Subtotal:", 380, currentY, { width: 70, align: "right" })
       .text(`Rs. ${subtotal.toLocaleString("en-IN")}`, 460, currentY, { width: 70, align: "right" });
    currentY += 20;

    if (order.couponCode && order.couponDiscount > 0) {
      doc.fillColor('#16a34a')
         .text(`Coupon (${order.couponCode}):`, 320, currentY, { width: 130, align: "right" })
         .text(`-Rs. ${order.couponDiscount.toLocaleString("en-IN")}`, 460, currentY, { width: 70, align: "right" });
      currentY += 20;
    }

    doc.fillColor(primaryColor)
       .text("Tax:", 380, currentY, { width: 70, align: "right" })
       .text(`Rs. ${tax.toLocaleString("en-IN")}`, 460, currentY, { width: 70, align: "right" });
    currentY += 20;

    doc.text("Delivery:", 380, currentY, { width: 70, align: "right" })
       .text(`Rs. ${delivery.toLocaleString("en-IN")}`, 460, currentY, { width: 70, align: "right" });
    currentY += 25;

    // Total Background and Text
    doc.rect(370, currentY, 175, 30).fillColor(primaryColor).fill();

    doc.fillColor('#ffffff')
       .font('Helvetica-Bold')
       .text("Total:", 380, currentY + 8, { width: 70, align: "right" })
       .text(`Rs. ${total.toLocaleString("en-IN")}`, 460, currentY + 8, { width: 70, align: "right" });

    // --- Footer ---
    const pageBottom = doc.page.height - 100;
    
    doc.moveTo(50, pageBottom - 20).lineTo(545, pageBottom - 20).strokeColor(borderColor).lineWidth(1).stroke();
    
    doc.fillColor(secondaryColor)
       .font('Helvetica')
       .fontSize(10)
       .text("Thank you for shopping with Male Fashion!", 50, pageBottom, { align: "center", width: 495 })
       .text("If you have any questions about this invoice, please contact support@malefashion.com", 50, pageBottom + 15, { align: "center", width: 495 });

    doc.end();

  } catch (error) {
    console.error("Invoice error:", error);
    res.redirect("/orders?error=server");
  }
};
const orderSuccess = async (req,res)=>{
    try {

        res.render("user/order-success")

    } catch (error) {
        console.log(error)
    }
}


const placeOrder = async (req,res)=>{
    try {

        console.log("Place order controller working")
const cartItems = req.session.cart
const selectedAddress = req.session.address
        const order = new Order({
            userId:req.session.user,
            items:cartItems,
            address:selectedAddress
        })

        await order.save()

        console.log("Order saved")

        res.status(200).json({
            success:true
        })

    } catch (error) {
        console.log(error)
        res.status(500).json({
            success:false,
            message:"Order failed"
        })
    }
}
const requestReturn=async(req,res)=>{
  const orderId=req.params.id
  await Order.findByIdAndUpdate(orderId,{returnStatus:"Requested",returnReason:req.body.reason})
  res.redirect("/orders")
}

const returnItem = async (req, res) => {
    try {
        const { itemId, reason } = req.body;
        const order = await Order.findOne({ _id: req.params.id, userId: req.session.user });

        if (!order || order.status !== "Delivered") {
            return res.status(400).json({ success: false, message: "Only delivered orders can have items returned" });
        }

        const item = order.items.id(itemId);
        if (!item) {
            return res.status(404).json({ success: false, message: "Item not found" });
        }

        if (item.returnStatus && item.returnStatus !== "None" && item.returnStatus !== "Rejected") {
            return res.status(400).json({ success: false, message: "A return request already exists for this item" });
        }

        if (!reason || !reason.trim()) {
            return res.status(400).json({ success: false, message: "Please provide a return reason" });
        }

        item.returnStatus = "Requested";
        item.returnReason = reason.trim();
        await order.save();

        res.status(500).json({ success: true, message: "Return request submitted. Awaiting admin approval." });
    } catch (error) {
        console.error("Return item error", error);
        res.status(500).json({ success: false, message: "Something went wrong" });
    }
}

module.exports={listOrder,placeOrder,orderSuccess,cancelOrder,orderDetail,cancelItem,returnOrder,downloadInvoice,requestReturn,returnItem}