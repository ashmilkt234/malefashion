const nodemailer = require("nodemailer");

const sendVerificationEmail = async (email, otp) => {
  try {
    console.log("Sending OTP:", otp, "to", email);
    const emailUser = process.env.NODEMAILER_EMAIL ? process.env.NODEMAILER_EMAIL.trim() : "";
    const emailPass = process.env.NODEMAILER_PASSWORD ? process.env.NODEMAILER_PASSWORD.trim().replace(/\s+/g, "") : "";

    const transporter = nodemailer.createTransport({
      service: "gmail",
      port: process.env.EMAIL_PORT || 587,
      secure: false,
      auth: {
        user: emailUser,
        pass: emailPass,
      },
    });

    const info = await transporter.sendMail({
      from: emailUser,
      to: email,
      subject: "Verify your account",
      text: `Your OTP is ${otp}`,
      html: `<b>Your OTP: ${otp}</b>`,
    });

    console.log("Email accepted:", info && info.accepted);

    return Boolean(info && info.accepted && info.accepted.length > 0);
  } catch (error) {
    console.error("Error sending email:", error);
    return false;
  }
};

module.exports = sendVerificationEmail;
