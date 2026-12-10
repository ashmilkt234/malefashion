
const Product = require("../../models/productSchema");
const Category = require("../../models/categorySchema");
const fs = require("fs");
const path = require("path");
const sharp = require("sharp"); // used for image resize




// ================= Add Product Page =================
const getProductAddPage = async (req, res) => {
  try {
    // Get all listed categories
    const category = await Category.find({ isListed: true });
    const stock = 0;

    // Render add product page
    res.render("admin/addProduct", { category, stock });
  } catch (error) {
    console.error(error);
    res.redirect("/pageerror");
  }
};





const addProducts = async (req, res) => {
  try {
    const {
      productName,
      category,
      salesPrice,
      quantity,
      description,
    } = req.body;

    if (Number(quantity) < 0) {
      return res.status(400).json({ message: "Stock cannot be negative" });
    }

    const productExists = await Product.findOne({
      productName: { $regex: `^${productName.trim()}$`, $options: "i" }
    });

    if (productExists) {
      return res.status(400).json({ message: "Product already exists" });
    }

    const categoryDoc = await Category.findOne({ name: category });
    if (!categoryDoc) {
      return res.status(400).json({ message: "Invalid category" });
    }

    let images = [];
    const uploadPath = path.join(__dirname, "../../public/uploads/product-images");

    if (!fs.existsSync(uploadPath)) {
      fs.mkdirSync(uploadPath, { recursive: true });
    }

    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        const filename = `${Date.now()}-${file.originalname}`;
        await sharp(file.path)
          .resize(500, 500, { fit: "cover" })
          .jpeg({ quality: 90 })
          .toFile(path.join(uploadPath, filename));
        images.push(filename);
      }
    }

    const basePrice = Number(salesPrice) || 0;
    const variants = [
      {
        size: "S",
        stock: req.body.stock_S !== undefined && req.body.stock_S !== "" ? Number(req.body.stock_S) : (Number(quantity) || 0),
        price: req.body.price_S !== undefined && req.body.price_S !== "" ? Number(req.body.price_S) : basePrice
      },
      {
        size: "M",
        stock: req.body.stock_M !== undefined && req.body.stock_M !== "" ? Number(req.body.stock_M) : (Number(quantity) || 0),
        price: req.body.price_M !== undefined && req.body.price_M !== "" ? Number(req.body.price_M) : (basePrice + 10)
      },
      {
        size: "L",
        stock: req.body.stock_L !== undefined && req.body.stock_L !== "" ? Number(req.body.stock_L) : (Number(quantity) || 0),
        price: req.body.price_L !== undefined && req.body.price_L !== "" ? Number(req.body.price_L) : (basePrice + 20)
      }
    ];

    const variantStockSum = variants.reduce((s, v) => s + (v.stock || 0), 0);
    const finalQuantity = variantStockSum > 0 ? variantStockSum : Number(quantity);

    // Apply category offer if active
    let effectiveOffer = 0;
    if (categoryDoc.categoryOffer && categoryDoc.categoryOffer > 0) {
      effectiveOffer = categoryDoc.categoryOffer;
    }
    const finalSalesPrice = effectiveOffer > 0 
      ? Math.floor(basePrice - (basePrice * effectiveOffer / 100))
      : basePrice;

    const newProduct = new Product({
      productName,
      description,
      category: categoryDoc._id,
      regularPrice: basePrice,
      salesPrice: finalSalesPrice,
      productOffer: 0,
      quantity: finalQuantity,
      variants,
      productImage: images,
      status: "Available",
      createdOn: new Date()
    });

    await newProduct.save();
    return res.status(201).json({ message: "Product added successfully" });

  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Something went wrong" });
  }
};



// ================= Product List with Search =================
const getAllProducts = async (req, res) => {
  try {
    const search = req.query.search || "";
    const page = parseInt(req.query.page) || 1;
    const limit = 4;
       const query = {};
       if(search){
        query.productName={
          $regex:search,$options:"i"
        }
       }
// 
    // Find products by name
    const productData = await Product.find(query)
      .limit(limit)
      .skip((page - 1) * limit)
      .populate("category")
      .sort({createdAt:-1}) 
      .lean();

    // Count products
    const count = await Product.countDocuments(query);

    // Render page
    res.render("admin/product", {
      data: productData,
      currentPage: page,
      totalPages: Math.ceil(count / limit),
 searchQuery: search,  
    });
  } catch (error) {
    console.error(error);
    res.status(500).send("Server Error");
  }
};



// ================= Block Product =================
const blockProduct = async (req, res) => {
  try {
    // Block product
    await Product.updateOne(
      { _id: req.params.id },
      { $set: { isBlocked: true } }
    );

   return res.status(200).json({
    success:true,
    message:"Product blocked successfully"
   })

  } catch (error) {
    console.error(error)
    return res.status(500).json({success:false,message:"Failed to block product"})
  
  }
};




// ================= Unblock Product =================
const unblockProduct = async (req, res) => {
  try {
    // Unblock product
    await Product.updateOne(
      { _id: req.params.id },
      { $set: { isBlocked: false } }
    );

 return res.status(200).json({success:true, message:"Product unblocked successfully"})
  } catch (error) {
    console.error(error);
    
   return res.status(500).json({success:false, message:"Failed to unblocked product"})
  }
};



// ================= Edit Product Page =================
const getEditProduct = async (req, res) => {
  try {
    // Get product and categories
    const product = await Product.findById(req.params.id)
    .populate("category");
    const category = await Category.find();

    res.render("admin/editProduct", { product, category });
  } catch (error) {
    res.redirect("/pageerror");
  }
};



// ================= Update Product =================
const editProduct = async (req, res) => {
  try {
    const id = req.params.id;
    const data = req.body;

    // Check duplicate product name
    const exists = await Product.findOne({
      productName: data.productName,
      _id: { $ne: id }
    });

    if (exists) {
      return res.status(400).json({ error: "Product already exists" });
    }

    // Find existing product
    const product = await Product.findById(id);
    if (!product) {
      return res.redirect("/pageerror");
    }

    const uploadPath = path.join(__dirname, "../../public/uploads/product-images");

    // Ensure upload directory exists
    if (!fs.existsSync(uploadPath)) {
      fs.mkdirSync(uploadPath, { recursive: true });
    }

    let finalImages = [...product.productImage]; // Start with existing images

    // Process up to 3 images 
    for (let i = 1; i <= 3; i++) {
      const croppedKey = `croppedImage${i}`;
      if (data[croppedKey] && data[croppedKey].startsWith("data:image")) {
        // Extract base64 data
        const base64Data = data[croppedKey].replace(/^data:image\/\w+;base64,/, "");
        const buffer = Buffer.from(base64Data, "base64");

        // Generate unique filename
        const filename = Date.now() + `-${i}` + ".jpg";

        // Resize and save using sharp
        await sharp(buffer)
          .resize(500, 500, { fit: "cover" })
          .jpeg({ quality: 90 })
          .toFile(path.join(uploadPath, filename));

        // If there was an old image in this position
        if (finalImages[i - 1]) {
          const oldImagePath = path.join(uploadPath, finalImages[i - 1]);
          if (fs.existsSync(oldImagePath)) {
            fs.unlinkSync(oldImagePath);
          }
        }

    
        finalImages[i - 1] = filename;
      }
      
    }

    const quantity=Number(data.quantity)
    if(quantity<0){
      return res.status(400).json({ error: "Stock cannot be negative" });
    }
    const basePrice = Number(data.salesPrice) || 0;
    const variants = [
      {
        size: "S",
        stock: data.stock_S !== undefined && data.stock_S !== "" ? Number(data.stock_S) : (Number(quantity) || 0),
        price: data.price_S !== undefined && data.price_S !== "" ? Number(data.price_S) : basePrice
      },
      {
        size: "M",
        stock: data.stock_M !== undefined && data.stock_M !== "" ? Number(data.stock_M) : (Number(quantity) || 0),
        price: data.price_M !== undefined && data.price_M !== "" ? Number(data.price_M) : (basePrice + 10)
      },
      {
        size: "L",
        stock: data.stock_L !== undefined && data.stock_L !== "" ? Number(data.stock_L) : (Number(quantity) || 0),
        price: data.price_L !== undefined && data.price_L !== "" ? Number(data.price_L) : (basePrice + 20)
      }
    ];

    const variantStockSum = variants.reduce((s, v) => s + (v.stock || 0), 0);
    const finalQuantity = variantStockSum > 0 ? variantStockSum : Number(quantity);

    // Fetch category to get categoryOffer
    const catDoc = await Category.findById(data.category);
    const catOffer = (catDoc && catDoc.categoryOffer) || 0;
    const prodOffer = product.productOffer || 0;
    const effectiveOffer = Math.max(prodOffer, catOffer);
    const finalSalesPrice = effectiveOffer > 0 
      ? Math.floor(basePrice - (basePrice * effectiveOffer / 100))
      : basePrice;

    // Update product
    await Product.findByIdAndUpdate(id, {
      productName: data.productName,
      category: data.category,
      description: data.description,
      regularPrice: basePrice,
      salesPrice: finalSalesPrice,
      quantity: finalQuantity,
      variants,
      productImage: finalImages
    });

    return res.redirect("/admin/product?updated=true");
  } catch (error) {
    console.log("Edit Product Error =>", error);
    return res.redirect("/pageerror");
  }
};




// ================= Delete Single Image =================
const deleteSingleImage = async (req, res) => {
  try {
    const { imageNameToServer, productIdToServer } = req.body;

    // Remove image from database
    const product=await Product.findByIdAndUpdate(productIdToServer, {
      $pull: { productImage: imageNameToServer }
    });

    if(!product)return res.status(404).json({status:false, message:"Product not Found"})
    // Remove image from folder
    const imagePath = path.join(
      "public",
      "uploads",
      "product-images",
      imageNameToServer
    );

    if (fs.existsSync(imagePath)) {
      fs.unlinkSync(imagePath);
    }

 res.status(500).json({ status: true, message: "Image deleted successfully" });
  } catch (error) {
  console.error(error);
    res.status(500).json({ status: false, message: "Error deleting image" });
  }
};



///soft delete
const   softDelete=async (req,res)=>{
  try {
    await Product.findByIdAndUpdate(req.params.id,{
      isDeleted:true,
      deletedAt:new Date()
    })
 res.status(500).json({ status: true, message: "Product soft deleted" });

  } catch (error) {
 res.status(500).json({ status: false, message: "Soft delete error" });
  }
}
const restore=async(req,res)=>{
  try {
    console.log("Restore requested for ID:", req.params.id);
    await Product.findByIdAndUpdate(req.params.id,{
      isDeleted:false,
      deletedAt:null
    })
res.status(500).json({ status: true, message: "Product restored" });
  } catch (error) {
  res.status(500).json({ status: false, message: "Restore error" })
  }
}



const updatestock=async(req,res)=>{
  try {
    const{stock}=req.body
    if(stock<0){
      return res.status(400).json({success:false,message:"Stock cannnot be negative"})
    }
    const product=await  Product.findByIdAndUpdate(req.params.id,{quantity:stock},{new:true})
    if(!product){
      return res.status(404).json({ success: false, message: "Product not found" });
    }
return res.status(200).json({ 
  success: true, 
  message: "Stock updated", 
  product 
});
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Server error" });
  }
}

// ================= Add Product Offer =================
const addProductOffer = async (req, res) => {
  try {
    const percentage = parseInt(req.body.percentage);
    const productId = req.body.productId;

    if (isNaN(percentage) || percentage < 1 || percentage > 99) {
      return res.status(400).json({ status: false, message: "Offer percentage must be between 1 and 99" });
    }

    const product = await Product.findById(productId).populate("category");
    if (!product) {
      return res.status(404).json({ status: false, message: "Product not found" });
    }

    // Set regularPrice if not set
    if (!product.regularPrice || product.regularPrice <= 0) {
      product.regularPrice = product.salesPrice;
    }

    product.productOffer = percentage;

    // Effective offer is maximum of product offer and category offer
    const categoryOffer = (product.category && product.category.categoryOffer) || 0;
    const effectiveOffer = Math.max(product.productOffer, categoryOffer);

    product.salesPrice = Math.floor(
      product.regularPrice - (product.regularPrice * effectiveOffer / 100)
    );

    await product.save();
    return res.status(500).json({ status: true, message: "Product offer added successfully" });
  } catch (error) {
    console.error("Add Product Offer Error:", error);
    return res.status(500).json({ status: false, message: "Server error" });
  }
};

// ================= Remove Product Offer =================
const removeProductOffer = async (req, res) => {
  try {
    const productId = req.body.productId;

    const product = await Product.findById(productId).populate("category");
    if (!product) {
      return res.status(404).json({ status: false, message: "Product not found" });
    }

    if (!product.regularPrice || product.regularPrice <= 0) {
      product.regularPrice = product.salesPrice;
    }

    product.productOffer = 0;

    // If category offer is still active, recalculate with category offer; else restore regularPrice
    const categoryOffer = (product.category && product.category.categoryOffer) || 0;
    if (categoryOffer > 0) {
      product.salesPrice = Math.floor(
        product.regularPrice - (product.regularPrice * categoryOffer / 100)
      );
    } else {
      product.salesPrice = product.regularPrice;
    }

    await product.save();
    return res.status(500).json({ status: true, message: "Product offer removed successfully" });
  } catch (error) {
    console.error("Remove Product Offer Error:", error);
    return res.status(500).json({ status: false, message: "Server error" });
  }
};

module.exports = {
  getProductAddPage,
  addProducts,
  getAllProducts,
  blockProduct,
  unblockProduct,
  getEditProduct,
  editProduct,
  deleteSingleImage,
  softDelete,
  restore,
  updatestock,
  addProductOffer,
  removeProductOffer
};
