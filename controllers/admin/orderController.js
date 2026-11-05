const Order = require("../../models/orderSchema");
const Product = require("../../models/productSchema");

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

    const order = await Order.findById(req.params.id).populate("userId", "name email")       
      .populate("items.productId", "productName salesPrice").lean()

    if(!order){
      return res.redirect("/admin/orders")
    }

    res.render("admin/editOrder",{order})

  }catch(error){
    console.log("Edit order error",error)
    res.redirect("/admin/orders")
  }
}


const updateOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const allowedStatuses = [
      "Pending",
      "Processing",
      "Shipped",
      "Delivered"
    ];

    if (!allowedStatuses.includes(status)) {
      req.flash("error", "Invalid order status");
      return res.redirect(`/admin/orders/edit/${id}`);
    }

    const order = await Order.findById(id);

    if (!order) {
      req.flash("error", "Order not found");
      return res.redirect("/admin/orders");
    }

    if (
      order.status === "Cancelled" ||
      order.returnStatus === "Returned" ||
      order.returnStatus === "Approved"
    ) {
      req.flash("error", "This order cannot be updated");
      return res.redirect(`/admin/orders/edit/${id}`);
    }

    order.status = status;
    await order.save();

    req.flash("success", "Order updated successfully");
    res.redirect("/admin/orders");

  } catch (error) {
    console.error("Update order error:", error);
    req.flash("error", "Unable to update order");
    res.redirect("/admin/orders");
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

    // Process refund if online payment (not COD)
    if (order.paymentMethod && order.paymentMethod.toLowerCase() !== "cod") {
      const totalRefund = order.totalAmount || (refundAmount * 1.05 + 50);
      const User = require("../../models/userSchema");
      const user = await User.findById(order.userId);
      if (user) {
        user.wallet = (user.wallet || 0) + totalRefund;
        await user.save();
      }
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
    order.totalAmount = order.subtotal + order.deliveryCharge + order.tax;

    if (activeItems.length === 0) {
      order.status = "Cancelled";
    }

    // Process refund if online payment (not COD)
    if (order.paymentMethod && order.paymentMethod.toLowerCase() !== "cod") {
      const itemRefund = (item.price * item.quantity) * 1.05; // 5% tax
      const User = require("../../models/userSchema");
      const user = await User.findById(order.userId);
      if (user) {
        user.wallet = (user.wallet || 0) + itemRefund;
        await user.save();
      }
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
