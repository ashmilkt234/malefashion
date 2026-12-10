// List of all 28 States and 8 Union Territories in India
const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry"
];

const isValidIndianState = (state) => {
  if (!state || typeof state !== "string") return false;
  const normalized = state.trim().toLowerCase();
  return INDIAN_STATES.some((s) => s.toLowerCase() === normalized);
};

// Validate and normalize address input
const validateAddressInput = (data) => {
  const errors = {};

  // Extract raw fields
  const rawName = (data.name || `${data.first_name || ""} ${data.last_name || ""}`).trim();
  const rawPhone = (data.phone || "").toString().trim();
  const rawHouse = (data.house_name || data.house || "").trim();
  const rawStreet = (data.street || "").trim();
  const rawAddressLine = (data.address_line || "").trim();
  const rawLandmark = (data.landmark || "").trim();
  const rawCity = (data.city || "").trim();
  const rawDistrict = (data.district || "").trim();
  const rawState = (data.state || "").trim();
  const rawPincode = (data.pincode || "").toString().trim();
  const rawCountry = (data.country || "India").trim();
  const rawAltPhone = (data.alternate_phone || "").toString().trim();

  // Determine building & street if unified address_line was passed
  let house_name = rawHouse;
  let street = rawStreet;
  let address_line = rawAddressLine;

  if (house_name && street) {
    address_line = `${house_name}, ${street}`;
  } else if (address_line && (!house_name || !street)) {
    const parts = address_line.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      if (!house_name) house_name = parts[0];
      if (!street) street = parts.slice(1).join(", ");
    } else {
      if (!house_name) house_name = address_line;
      if (!street) street = address_line;
    }
  }

  // 1. Full Name: Required, 3 - 50 chars, letters and spaces only
  if (!rawName) {
    errors.name = "Full name is required.";
  } else if (rawName.length < 3 || rawName.length > 50) {
    errors.name = "Full name must be between 3 and 50 characters.";
  } else if (!/^[A-Za-z\s]+$/.test(rawName)) {
    errors.name = "Full name can only contain letters and spaces.";
  }

  // 2. Mobile Number: Required, 10 digits, starts with 6, 7, 8, or 9
  if (!rawPhone) {
    errors.phone = "Mobile number is required.";
  } else if (!/^[6-9]\d{9}$/.test(rawPhone)) {
    errors.phone = "Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.";
  }

  // 3. House / Building Name: Required, 3 - 100 chars, not empty spaces
  if (!house_name) {
    errors.house_name = "House / Building name is required.";
  } else if (house_name.length < 3 || house_name.length > 100) {
    errors.house_name = "House / Building name must be between 3 and 100 characters.";
  }

  // 4. Street / Locality: Required, 3 - 100 chars
  if (!street) {
    errors.street = "Street / Locality is required.";
  } else if (street.length < 3 || street.length > 100) {
    errors.street = "Street / Locality must be between 3 and 100 characters.";
  }

  // 5. Landmark: Optional, max 100 chars
  if (rawLandmark && rawLandmark.length > 100) {
    errors.landmark = "Landmark cannot exceed 100 characters.";
  }

  // 6. City: Required, 2 - 50 chars
  if (!rawCity) {
    errors.city = "City is required.";
  } else if (rawCity.length < 2 || rawCity.length > 50) {
    errors.city = "City must be between 2 and 50 characters.";
  } else if (!/^[A-Za-z\s.-]+$/.test(rawCity)) {
    errors.city = "City can only contain letters and spaces.";
  }

  // 7. District: Required, 2 - 50 chars
  if (!rawDistrict) {
    errors.district = "District is required.";
  } else if (rawDistrict.length < 2 || rawDistrict.length > 50) {
    errors.district = "District must be between 2 and 50 characters.";
  } else if (!/^[A-Za-z\s.-]+$/.test(rawDistrict)) {
    errors.district = "District can only contain letters and spaces.";
  }

  // 8. State: Required, valid Indian state / UT
  if (!rawState) {
    errors.state = "State is required.";
  } else if (!isValidIndianState(rawState)) {
    errors.state = "Please select a valid Indian State or Union Territory.";
  }

  // 9. PIN Code: Required, exactly 6 digits, cannot start with 0
  if (!rawPincode) {
    errors.pincode = "PIN code is required.";
  } else if (!/^[1-9]\d{5}$/.test(rawPincode)) {
    errors.pincode = "PIN code must be exactly 6 digits and cannot start with 0.";
  }

  // 10. Country: Required, default India
  const country = rawCountry || "India";
  if (country.toLowerCase() !== "india") {
    errors.country = "Currently we only deliver to addresses in India.";
  }

  // Optional Alternate Phone check
  if (rawAltPhone && !/^[6-9]\d{9}$/.test(rawAltPhone)) {
    errors.alternate_phone = "Alternate phone must be a valid 10-digit Indian number starting with 6, 7, 8, or 9.";
  }

  // Canonical state match
  const canonicalState = INDIAN_STATES.find(
    (s) => s.toLowerCase() === rawState.toLowerCase()
  ) || rawState;

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    sanitized: {
      name: rawName,
      phone: rawPhone,
      house_name,
      street,
      address_line: address_line || `${house_name}, ${street}`,
      landmark: rawLandmark,
      city: rawCity,
      district: rawDistrict,
      state: canonicalState,
      pincode: rawPincode,
      country: "India",
      alternate_phone: rawAltPhone
    }
  };
};

module.exports = {
  INDIAN_STATES,
  isValidIndianState,
  validateAddressInput
};
