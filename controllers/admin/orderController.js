const Order = require("../../models/orderSchema");
const Product = require("../../models/productSchema");
const { creditWallet } = require("../user/walletController");

const loadOrders = async (req, res) => {
  try {
   const search=req.query.search||""; 
      const status  = req.query.status || "";
          const sort    = req.query.sort   || "latest";
const page= parseInt(req.query.page) || 1
const limit=10
const skip=(page-1)*limit
let query = {}
if(search){
  query.$or=[  { orderID: { $regex: search, $options: "i" } }
      ]
}
  if (status) {
  query.$or = [
    { status: status },
    { returnStatus: status }
  ];
}

    const sortOrder = sort === "oldest" ? 1 : -1


const totalOrders=await Order.countDocuments(query)
const totalPages = Math.ceil(totalOrders / limit)
    const orders = await Order.find(query)
      .populate("userId", "name")   
      .populate("items.productId","productName") 
      .sort({ createdAt: sortOrder })
      .skip(skip)
      .limit(limit)

  const filteredOrders = orders.filter(order =>
      order.userId?.name?.toLowerCase().includes(search.toLowerCase()) ||
      order.orderID?.toLowerCase().includes(search.toLowerCase()) 
    );
    res.render("admin/order", { orders:filteredOrders,    currentPage: page,
      totalPages ,search,status,sort});
    

  } catch (error) {
    console.log("Order load error:", error);
    res.render("admin/order", { orders: [] ,currentPage: 1, 
      totalPages: 1, 
      search: "", 
      status: "", 
      sort: "latest"});
  }
};

const editOrderPage = async (req,res)=>{
  try{

    const order = await Order.findById(req.params.id)
      .populate("userId", "name email phone")       
      .populate("items.productId", "productName salesPrice productImage images")
      .lean();

    if(!order){
      return res.redirect("/admin/orders");
    }

    res.render("admin/editOrder", { order });

  }catch(error){
    console.log("Edit order error",error);
    res.redirect("/admin/orders");
  }
};


const updateOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const allowedStatuses = [
      "Pending",
      "Shipped",
      "Out for Delivery",
      "Delivered",
      "Cancelled"
    ];

    if (!status || !allowedStatuses.includes(status)) {
      if (req.xhr || req.headers.accept?.includes("json") || req.is("json")) {
        return res.status(400).json({ success: false, message: "Invalid order status" });
      }
      req.flash("error", "Invalid order status");
      return res.redirect(`/admin/orders/edit/${id}`);
    }

    const order = await Order.findById(id);

    if (!order) {
      if (req.xhr || req.headers.accept?.includes("json") || req.is("json")) {
        return res.status(404).json({ success: false, message: "Order not found" });
      }
      req.flash("error", "Order not found");
      return res.redirect("/admin/orders");
    }

    // Check if order is already cancelled or returned
    if (
      (order.status === "Cancelled" && status !== "Cancelled") ||
      order.returnStatus === "Returned" ||
      order.returnStatus === "Approved"
    ) {
      const msg = "This order has been cancelled or returned and cannot be modified";
      if (req.xhr || req.headers.accept?.includes("json") || req.is("json")) {
        return res.status(400).json({ success: false, message: msg });
      }
      req.flash("error", msg);
      return res.redirect(`/admin/orders/edit/${id}`);
    }

    // Enforce step-by-step status transitions
    const validTransitions = {
      "Pending": ["Pending", "Shipped", "Cancelled"],
      "Shipped": ["Shipped", "Out for Delivery", "Cancelled"],
      "Out for Delivery": ["Out for Delivery", "Delivered", "Cancelled"],
      "Delivered": ["Delivered"],
      "Cancelled": ["Cancelled"]
    };

    const allowedNext = validTransitions[order.status] || [];
    if (!allowedNext.includes(status)) {
      const msg = `Cannot change order status directly from ${order.status} to ${status}`;
      if (req.xhr || req.headers.accept?.includes("json") || req.is("json")) {
        return res.status(400).json({ success: false, message: msg });
      }
      req.flash("error", msg);
      return res.redirect(`/admin/orders/edit/${id}`);
    }

    if (order.status !== status) {
      const prevStatus = order.status;
      order.status = status;

      if (!order.statusHistory) order.statusHistory = [];
      order.statusHistory.push({
        status: status,
        date: new Date(),
        comment: `Order status changed from ${prevStatus} to ${status} by admin`
      });

      // Status specific actions:
      if (status === "Cancelled") {
        let refundAmount = 0;
        for (let item of order.items) {
          if (item.status !== "Cancelled") {
            await Product.findByIdAndUpdate(item.productId, {
              $inc: { quantity: item.quantity }
            });
            if (item.size) {
              await Product.updateOne(
                { _id: item.productId, "variants.size": item.size },
                { $inc: { "variants.$.stock": item.quantity } }
              );
            }
            refundAmount += item.price * item.quantity;
            item.status = "Cancelled";
          }
        }

        // Refund if online paid
        if (order.paymentMethod && order.paymentMethod.toLowerCase() !== "cod" && order.paymentStatus === "Paid") {
          const totalRefund = order.totalAmount || (refundAmount * 1.05 + (order.deliveryCharge || 50));
          await creditWallet(
            order.userId,
            totalRefund,
            `Refund for order #${order.orderID} cancelled by admin`,
            order._id,
            order.orderID
          );
        }
      } else if (status === "Delivered") {
        for (let item of order.items) {
          if (item.status !== "Cancelled") {
            item.status = "Delivered";
          }
        }
        if (order.paymentMethod && order.paymentMethod.toLowerCase() === "cod") {
          order.paymentStatus = "Paid";
        }
      } else if (status === "Shipped" || status === "Out for Delivery") {
        for (let item of order.items) {
          if (item.status !== "Cancelled" && item.status !== "Delivered") {
            item.status = status;
          }
        }
      }

      await order.save();
    }

    if (req.xhr || req.headers.accept?.includes("json") || req.is("json")) {
      return res.status(200).json({
        success: true,
        message: `Order status updated to "${status}" successfully!`,
        status
      });
    }

    req.flash("success", `Order status updated to "${status}" successfully`);
    return res.redirect(`/admin/orders/edit/${id}`);

  } catch (error) {
    console.error("Update order error:", error);
    if (req.xhr || req.headers.accept?.includes("json") || req.is("json")) {
      return res.status(500).json({ success: false, message: "Unable to update order" });
    }
    req.flash("error", "Unable to update order");
    res.redirect(`/admin/orders/edit/${req.params.id}`);
  }
};



const cancelOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);

    if (!order) {
      req.flash("error", "Order not found");
      return res.redirect("/admin/orders");
    }

    if (["Cancelled", "Delivered", "Returned"].includes(order.status)) {
      req.flash("error", "Order cannot be cancelled");
      return res.redirect("/admin/orders");
    }

    let refundAmount = 0;

    // Restore stock for active items and mark them cancelled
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

    order.status = "Cancelled";
    order.cancelReason = req.body.reason || "Cancelled by admin";
    if (!order.statusHistory) order.statusHistory = [];
    order.statusHistory.push({
      status: "Cancelled",
      date: new Date(),
      comment: order.cancelReason
    });

    // Process refund if online payment (not COD)
    if (order.paymentMethod && order.paymentMethod.toLowerCase() !== "cod") {
      const totalRefund = order.totalAmount || (refundAmount * 1.05 + 50);
      await creditWallet(
        order.userId,
        totalRefund,
        `Refund for order #${order.orderID} cancelled by admin`,
        order._id,
        order.orderID
      );
    }

    await order.save();

    req.flash("success", "Order cancelled successfully");
    res.redirect("/admin/orders");

  } catch (error) {
    console.log("Cancel order error:", error);
    req.flash("error", "Something went wrong");
    res.redirect("/admin/orders");
  }
};

const cancelItem = async (req, res) => {
  try {
    const { orderId, itemId } = req.params;
    const order = await Order.findById(orderId);
    if (!order) {
      req.flash("error", "Order not found");
      return res.redirect("/admin/orders");
    }

    if (["Cancelled", "Delivered", "Returned"].includes(order.status)) {
      req.flash("error", "Order cannot be modified");
      return res.redirect(`/admin/orders/edit/${orderId}`);
    }

    const item = order.items.id(itemId);
    if (!item) {
      req.flash("error", "Item not found");
      return res.redirect(`/admin/orders/edit/${orderId}`);
    }

    if (item.status === "Cancelled") {
      req.flash("error", "Item is already cancelled");
      return res.redirect(`/admin/orders/edit/${orderId}`);
    }

    // Restore stock
    await Product.findByIdAndUpdate(item.productId, {
      $inc: { quantity: item.quantity }
    });

    item.status = "Cancelled";

    // Recalculate totals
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
    if (order.paymentMethod && order.paymentMethod.toLowerCase() !== "cod") {
      const itemRefund = (item.price * item.quantity) * 1.05; // 5% tax
      await creditWallet(
        order.userId,
        itemRefund,
        `Refund for cancelled item in order #${order.orderID}`,
        order._id,
        order.orderID
      );
    }

    await order.save();

    req.flash("success", "Item cancelled successfully");
    res.redirect(`/admin/orders/edit/${orderId}`);

  } catch (error) {
    console.error("Admin cancel item error:", error);
    req.flash("error", "Something went wrong");
    res.redirect("/admin/orders");
  }
};
const approveReturn = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.redirect("/admin/orders");

    if (order.returnStatus !== "Requested") {
      return res.redirect("/admin/orders");
    }

    // Restore stock for all items
    for (let item of order.items) {
      await Product.findByIdAndUpdate(item.productId, {
        $inc: { quantity: item.quantity }
      });
    }

    order.returnStatus = "Approved";
    order.status = "Cancelled"; // mark order as effectively closed

    await order.save();

    // Refund to wallet for online-paid orders
    if (order.paymentMethod && order.paymentMethod.toLowerCase() !== "cod" && order.paymentStatus === "Paid") {
      await creditWallet(
        order.userId,
        order.totalAmount,
        `Refund for returned order #${order.orderID}`,
        order._id,
        order.orderID
      );
    }

    res.redirect("/admin/orders");
  } catch (error) {
    console.error("Approve return error:", error);
    res.redirect("/admin/orders");
  }
};

const rejectReturn = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.redirect("/admin/orders");

    if (order.returnStatus !== "Requested") {
      return res.redirect("/admin/orders");
    }

    order.returnStatus = "Rejected";

    await order.save();

    res.redirect("/admin/orders");
  } catch (error) {
    console.error("Reject return error:", error);
    res.redirect("/admin/orders");
  }
};
const markReturned = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.redirect("/admin/orders");


    for (let item of order.items) {
      await Product.findByIdAndUpdate(item.productId, {
        $inc: { quantity: item.quantity }
      });
    }

    order.returnStatus = "Returned";
    order.status = "Cancelled"; 

    await order.save();

    res.redirect("/admin/orders");
  } catch (error) {
    console.error("Return complete error:", error);
    res.redirect("/admin/orders");
  }
};
const approveItemReturn = async (req, res) => {
  try {
    const { orderId, itemId } = req.params;
    const order = await Order.findById(orderId);
    if (!order) return res.redirect("/admin/orders");

    const item = order.items.id(itemId);
    if (!item || item.returnStatus !== "Requested") {
      return res.redirect(`/admin/orders/edit/${orderId}`);
    }

    // Restore stock for this specific item
    await Product.findByIdAndUpdate(item.productId, {
      $inc: { quantity: item.quantity }
    });

    item.returnStatus = "Approved";

    // Re-verify if all items in order are now effectively "Cancelled/Approved"
    const allItemsReturnedOrCancelled = order.items.every(i => 
      i.returnStatus === 'Approved' || i.returnStatus === 'Returned' || order.status === 'Cancelled'
    );
    if (allItemsReturnedOrCancelled) {
      order.status = "Cancelled";
    }

    await order.save();

    // Refund item amount to wallet for online-paid orders
    if (order.paymentMethod && order.paymentMethod.toLowerCase() !== "cod" && order.paymentStatus === "Paid") {
      const itemRefund = (item.price * item.quantity) * 1.05; // 5% tax
      await creditWallet(
        order.userId,
        itemRefund,
        `Refund for returned item in order #${order.orderID}`,
        order._id,
        order.orderID
      );
    }

    res.redirect(`/admin/orders/edit/${orderId}`);
  } catch (error) {
    console.error("Approve item return error:", error);
    res.redirect("/admin/orders");
  }
};

const rejectItemReturn = async (req, res) => {
  try {
    const { orderId, itemId } = req.params;
    const order = await Order.findById(orderId);
    if (!order) return res.redirect("/admin/orders");

    const item = order.items.id(itemId);
    if (!item || item.returnStatus !== "Requested") {
      return res.redirect(`/admin/orders/edit/${orderId}`);
    }

    item.returnStatus = "Rejected";
    await order.save();
    res.redirect(`/admin/orders/edit/${orderId}`);
  } catch (error) {
    console.error("Reject item return error:", error);
    res.redirect("/admin/orders");
  }
};

module.exports = { loadOrders, editOrderPage, updateOrder, cancelOrder, cancelItem, approveReturn, rejectReturn, markReturned, approveItemReturn, rejectItemReturn };
