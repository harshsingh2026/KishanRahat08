const API_BASE = "http://localhost:3000/api";

function randomPhone() {
  return "98" + Math.floor(10000000 + Math.random() * 90000000);
}

async function registerAndLogin(name, mobile, role) {
  const regPayload = {
    name,
    mobile,
    password: "Password@123",
    role,
    location: "Indore Mandi, MP",
  };
  if (role === "wholesaler" || role === "buyer") {
    regPayload.businessName = `${name} Enterprises`;
  }
  if (role === "logistics") {
    regPayload.vehicleNumber = "MP-09-AB-9999";
    regPayload.vehicleType = "truck";
  }

  const regRes = await fetch(`${API_BASE}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(regPayload),
  });
  const regData = await regRes.json();
  if (regRes.ok && regData.token) {
    return { token: regData.token, user: regData.user };
  }

  const logRes = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mobile, password: "Password@123", role }),
  });
  const logData = await logRes.json();
  if (!logRes.ok) {
    throw new Error(`Login failed for ${mobile}: ${JSON.stringify(logData)}`);
  }
  return { token: logData.token, user: logData.user };
}

async function runTests() {
  console.log("=== STARTING PAYMENT ACCOUNTS SUITE ===");

  const farmerPhone = randomPhone();
  const buyerPhone = randomPhone();

  console.log(`\n[1] Registering User A (Farmer) with phone ${farmerPhone}...`);
  const userA = await registerAndLogin("Kisan Ramesh", farmerPhone, "farmer");
  console.log(`User A authenticated. ID: ${userA.user.id || userA.user._id}`);

  console.log(`\n[2] Registering User B (Buyer) with phone ${buyerPhone}...`);
  const userB = await registerAndLogin("Vyapari Suresh", buyerPhone, "wholesaler");
  console.log(`User B authenticated. ID: ${userB.user.id || userB.user._id}`);

  // Test 1: User A adds a Bank Account
  console.log("\n[3] Adding Bank Account for User A...");
  const rawBankAccNumber = "123456789012";
  const bankPayload = {
    accountType: "bank_account",
    accountHolderName: "Kisan Ramesh",
    bankName: "State Bank of India",
    accountNumber: rawBankAccNumber,
    ifscCode: "SBIN0001234",
    branchName: "Indore Central",
    isPrimary: true,
  };

  const addBankRes = await fetch(`${API_BASE}/payment-accounts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userA.token}`,
    },
    body: JSON.stringify(bankPayload),
  });

  const addBankData = await addBankRes.json();
  console.log(`Add Bank Account HTTP Status: ${addBankRes.status}`);
  console.log(`Add Bank Response:`, addBankData);

  if (!addBankRes.ok || !addBankData.success) {
    throw new Error(`Failed to add bank account: ${JSON.stringify(addBankData)}`);
  }

  const bankAccount = addBankData.account;
  if (!bankAccount.accountNumberLast4 || bankAccount.accountNumberLast4 !== "9012") {
    throw new Error(`Invalid accountNumberLast4: ${bankAccount.accountNumberLast4}`);
  }
  if (!bankAccount.maskedAccountNumber || !bankAccount.maskedAccountNumber.includes("9012")) {
    throw new Error(`Invalid maskedAccountNumber: ${bankAccount.maskedAccountNumber}`);
  }
  if (bankAccount.accountNumber) {
    throw new Error("SECURITY VIOLATION: Full account number exposed in response payload!");
  }
  if (!bankAccount.isPrimary) {
    throw new Error("Expected first account to be primary");
  }
  console.log("✅ Bank Account added successfully with secure masking.");

  // Test 2: User A adds a UPI ID
  console.log("\n[4] Adding UPI ID for User A...");
  const rawUpiId = "kisan.ramesh@oksbi";
  const upiPayload = {
    accountType: "upi",
    accountHolderName: "Kisan Ramesh",
    upiId: rawUpiId,
    isPrimary: false,
  };

  const addUpiRes = await fetch(`${API_BASE}/payment-accounts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userA.token}`,
    },
    body: JSON.stringify(upiPayload),
  });

  const addUpiData = await addUpiRes.json();
  console.log(`Add UPI HTTP Status: ${addUpiRes.status}`);
  console.log(`Add UPI Response:`, addUpiData);

  if (!addUpiRes.ok || !addUpiData.success) {
    throw new Error(`Failed to add UPI ID: ${JSON.stringify(addUpiData)}`);
  }

  const upiAccount = addUpiData.account;
  if (!upiAccount.maskedUpiId) {
    throw new Error(`Invalid maskedUpiId: ${upiAccount.maskedUpiId}`);
  }
  console.log("✅ UPI ID added successfully with secure masking.");

  // Test 3: List User A accounts
  console.log("\n[5] Listing User A accounts...");
  const listARes = await fetch(`${API_BASE}/payment-accounts`, {
    headers: { Authorization: `Bearer ${userA.token}` },
  });
  const listAData = await listARes.json();
  console.log(`List User A count: ${listAData.accounts?.length}`);

  if (listAData.accounts?.length !== 2) {
    throw new Error(`Expected 2 accounts, got ${listAData.accounts?.length}`);
  }
  for (const acc of listAData.accounts) {
    if (acc.accountNumber) {
      throw new Error(`SECURITY VIOLATION: Raw account number exposed in list view for ${acc._id}`);
    }
  }
  console.log("✅ User A list verified. Sensitive data correctly masked.");

  // Test 4: Set Primary Payment Method
  console.log("\n[6] Setting UPI ID as Primary...");
  const setPrimaryRes = await fetch(`${API_BASE}/payment-accounts/${upiAccount._id || upiAccount.id}/set-primary`, {
    method: "POST",
    headers: { Authorization: `Bearer ${userA.token}` },
  });
  const setPrimaryData = await setPrimaryRes.json();
  console.log(`Set Primary Response:`, setPrimaryData);

  if (!setPrimaryRes.ok || !setPrimaryData.success) {
    throw new Error(`Failed to set primary account: ${JSON.stringify(setPrimaryData)}`);
  }

  const listAAfterPrimaryRes = await fetch(`${API_BASE}/payment-accounts`, {
    headers: { Authorization: `Bearer ${userA.token}` },
  });
  const listAAfterPrimaryData = await listAAfterPrimaryRes.json();
  const upiAccNow = listAAfterPrimaryData.accounts.find((a) => (a._id || a.id) === (upiAccount._id || upiAccount.id));
  const bankAccNow = listAAfterPrimaryData.accounts.find((a) => (a._id || a.id) === (bankAccount._id || bankAccount.id));

  if (!upiAccNow.isPrimary || bankAccNow.isPrimary) {
    throw new Error("Primary toggle logic failed: UPI should be true, Bank should be false");
  }
  console.log("✅ Primary account updated atomically.");

  // Test 5: Edit Bank Account
  console.log("\n[7] Editing Bank Account details...");
  const editRes = await fetch(`${API_BASE}/payment-accounts/${bankAccount._id || bankAccount.id}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userA.token}`,
    },
    body: JSON.stringify({
      accountHolderName: "Kisan Ramesh Patel",
      branchName: "Indore Mandi Main",
    }),
  });
  const editData = await editRes.json();
  console.log(`Edit Response:`, editData);

  if (!editRes.ok || editData.account?.accountHolderName !== "Kisan Ramesh Patel") {
    throw new Error(`Failed to update account: ${JSON.stringify(editData)}`);
  }
  console.log("✅ Account edited successfully.");

  // Test 6: Authorization / Tenant Isolation
  console.log("\n[8] Testing Tenant Isolation (User B cannot access or modify User A's account)...");
  // User B tries to view/set-primary/delete User A's account
  const unauthorizedSetPrimary = await fetch(
    `${API_BASE}/payment-accounts/${bankAccount._id || bankAccount.id}/set-primary`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${userB.token}` },
    }
  );
  console.log(`User B set-primary attempt on User A's account HTTP status: ${unauthorizedSetPrimary.status}`);
  if (unauthorizedSetPrimary.status !== 403 && unauthorizedSetPrimary.status !== 404) {
    throw new Error(`SECURITY VIOLATION: User B was allowed to set-primary on User A's account! Status: ${unauthorizedSetPrimary.status}`);
  }

  const unauthorizedDelete = await fetch(
    `${API_BASE}/payment-accounts/${bankAccount._id || bankAccount.id}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${userB.token}` },
    }
  );
  console.log(`User B delete attempt on User A's account HTTP status: ${unauthorizedDelete.status}`);
  if (unauthorizedDelete.status !== 403 && unauthorizedDelete.status !== 404) {
    throw new Error(`SECURITY VIOLATION: User B was allowed to delete User A's account! Status: ${unauthorizedDelete.status}`);
  }

  const userBListRes = await fetch(`${API_BASE}/payment-accounts`, {
    headers: { Authorization: `Bearer ${userB.token}` },
  });
  const userBListData = await userBListRes.json();
  if (userBListData.accounts?.length !== 0) {
    throw new Error(`SECURITY VIOLATION: User B can see accounts (${userBListData.accounts.length}) when they have 0!`);
  }
  console.log("✅ Tenant isolation verified: User A and User B accounts are strictly isolated.");

  // Test 7: Validation edge cases
  console.log("\n[9] Testing Validation Rejections...");
  // Invalid IFSC
  const badIfscRes = await fetch(`${API_BASE}/payment-accounts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userA.token}`,
    },
    body: JSON.stringify({
      accountType: "bank_account",
      accountHolderName: "Kisan Ramesh",
      bankName: "SBI",
      accountNumber: "1234567890",
      ifscCode: "INVALID_IFSC",
    }),
  });
  if (badIfscRes.status !== 400) {
    throw new Error(`Expected status 400 for bad IFSC, got ${badIfscRes.status}`);
  }
  console.log("✅ Invalid IFSC rejected with 400.");

  // Invalid UPI ID
  const badUpiRes = await fetch(`${API_BASE}/payment-accounts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userA.token}`,
    },
    body: JSON.stringify({
      accountType: "upi",
      accountHolderName: "Kisan Ramesh",
      upiId: "not_a_valid_upi_handle",
    }),
  });
  if (badUpiRes.status !== 400) {
    throw new Error(`Expected status 400 for bad UPI, got ${badUpiRes.status}`);
  }
  console.log("✅ Invalid UPI rejected with 400.");

  // Test 8: Delete Account
  console.log("\n[10] Deleting UPI Account for User A...");
  const deleteRes = await fetch(`${API_BASE}/payment-accounts/${upiAccount._id || upiAccount.id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${userA.token}` },
  });
  const deleteData = await deleteRes.json();
  console.log("Delete Response:", deleteData);
  if (!deleteRes.ok || !deleteData.success) {
    throw new Error(`Failed to delete account: ${JSON.stringify(deleteData)}`);
  }

  const listAfterDelete = await fetch(`${API_BASE}/payment-accounts`, {
    headers: { Authorization: `Bearer ${userA.token}` },
  });
  const listAfterDeleteData = await listAfterDelete.json();
  if (listAfterDeleteData.accounts?.length !== 1) {
    throw new Error(`Expected 1 account remaining, got ${listAfterDeleteData.accounts?.length}`);
  }
  // The remaining bank account should automatically become primary
  if (!listAfterDeleteData.accounts[0].isPrimary) {
    throw new Error("Remaining account was expected to be promoted to primary automatically");
  }
  console.log("✅ Account deleted and remaining account auto-promoted to primary.");

  // Test 9: Re-login and Verify Persistence
  console.log("\n[11] Logging out & logging back in to verify persistence...");
  const relogRes = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mobile: farmerPhone, password: "Password@123", role: "farmer" }),
  });
  const relogData = await relogRes.json();
  const listAfterRelog = await fetch(`${API_BASE}/payment-accounts`, {
    headers: { Authorization: `Bearer ${relogData.token}` },
  });
  const listAfterRelogData = await listAfterRelog.json();
  if (listAfterRelogData.accounts?.length !== 1) {
    throw new Error(`Account failed to persist after relog! Count: ${listAfterRelogData.accounts?.length}`);
  }
  console.log("✅ Data persistence verified across sessions.");

  console.log("\n==========================================");
  console.log("🎉 ALL PAYMENT ACCOUNT TESTS PASSED (PASS)");
  console.log("==========================================");
}

runTests().catch((err) => {
  console.error("\n❌ TEST FAILED:", err);
  process.exit(1);
});
