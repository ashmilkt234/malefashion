// middleware/wishlistCount.js

const Wishlist = require("../models/wishlistSchema");

const wishlistCountMiddleware = async (req, res, next) => {
  try {
    if (req.session.user) {
      const wishlist = await Wishlist.findOne({
        user_id: req.session.user,
      });

   
      const count = wishlist ? wishlist.products.length : 0;

      res.locals.wishlistCount = count;
    } else {
      res.locals.wishlistCount = 0;
    }

    next();
  } catch (error) {
    console.error("Wishlist Count Error:", error);
    res.locals.wishlistCount = 0;
    next();
  }
};

module.exports = wishlistCountMiddleware;