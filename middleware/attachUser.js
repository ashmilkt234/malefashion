const User = require("../models/userSchema");

const attachUser = async (req, res, next) => {
  try {
    const userId = req.session.user || (req.user && req.user._id) || (req.session.passport && req.session.passport.user);
    if (!userId) {
      res.locals.user = null;
      return next();
    }
    const user = await User.findById(userId).lean();

    res.locals.user = user || null;
    next();
  } catch (err) {
    next(err);
  }
};

module.exports = attachUser;
