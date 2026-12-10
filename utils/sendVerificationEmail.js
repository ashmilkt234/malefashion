const nodemailer = require("nodemailer");

const sendVerificationEmail = async (email, otp) => {
    try {
        const emailUser = process.env.NODEMAILER_EMAIL?.trim();
        const emailPass = process.env.NODEMAILER_PASSWORD
            ?.trim()
            .replace(/\s+/g, "");

        if (!emailUser || !emailPass) {
            console.log("Email credentials missing in .env");
            return false;
        }

        const transporter = nodemailer.createTransport({
            host: "smtp.gmail.com",
            port: Number(process.env.EMAIL_PORT) || 587,
            secure: false,
            auth: {
                user: emailUser,
                pass: emailPass
            }
        });

        await transporter.verify();
        console.log("SMTP connection successful");

        const info = await transporter.sendMail({
            from: `"Male Fashion" <${emailUser}>`,
            to: email,
            subject: "Verify your account",
            text: `Your OTP is ${otp}`,
            html: `<b>Your OTP: ${otp}</b>`
        });

        console.log("Email accepted:", info.accepted);

        return info.accepted.length > 0;

    } catch (error) {
        console.log("Error Code:", error.code);
        console.log("Error Message:", error.message);
        console.log("SMTP Response:", error.response);

        return false;
    }
};

module.exports = sendVerificationEmail;