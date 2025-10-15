const functions = require("firebase-functions/v1");
const admin = require("firebase-admin");
const nodemailer = require("nodemailer");
const { Storage } = require("@google-cloud/storage");

admin.initializeApp();
const db = admin.firestore();
const storage = new Storage();

// Use environment variables instead of functions.config()
const gmailEmail = process.env.GMAIL_EMAIL || "sandeshkadel2314@gmail.com";
const gmailPassword = process.env.GMAIL_PASSWORD || "Sandesh@123";

// Email configuration
const emailTransporter = nodemailer.createTransporter({
  service: "gmail",
  auth: {
    user: gmailEmail,
    pass: gmailPassword,
  },
});

// Generate secure random password
function generateSecurePassword(length = 12) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*";
  let password = "";
  for (let i = 0; i < length; i++) {
    password += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return password;
}

// Reset password function
exports.resetPassword = functions.https.onCall(async (data, context) => {
  const { email } = data;

  try {
    // Generate new password
    const newPassword = generateSecurePassword();

    // Get user by email
    const userRecord = await admin.auth().getUserByEmail(email);

    // Update password in Firebase Auth
    await admin.auth().updateUser(userRecord.uid, {
      password: newPassword,
    });

    // Send email with new password
    const mailOptions = {
      from: gmailEmail,
      to: email,
      subject: "Your New CloudDrive Password",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #4f46e5;">CloudDrive Password Reset</h2>
          <p>Your password has been reset successfully.</p>
          <div style="background: #f3f4f6; padding: 15px; border-radius: 5px; margin: 20px 0;">
            <p style="margin: 0;"><strong>New Password:</strong> ${newPassword}</p>
          </div>
          <p>Please log in and change your password immediately.</p>
          <br>
          <p style="color: #6b7280; font-size: 14px;">
            <em>If you didn't request this reset, please contact support immediately.</em>
          </p>
        </div>
      `,
    };

    await emailTransporter.sendMail(mailOptions);

    return { success: true, message: "New password sent to email" };
  } catch (error) {
    console.error("Password reset error:", error);
    throw new functions.https.HttpsError("internal", "Error resetting password");
  }
});

// File upload completion handler
exports.onFileFinalize = functions.storage.object().onFinalize(async (object) => {
  const filePath = object.name;

  // Check if this is a user file (not thumbnail)
  if (!filePath.startsWith("users/") || !filePath.includes("/files/")) {
    return null;
  }

  // Extract user ID and file ID from path
  const pathParts = filePath.split("/");
  const userId = pathParts[1];
  const fileName = pathParts[3];
  const fileId = fileName.split("_")[0];

  try {
    // Get file metadata
    const [metadata] = await storage.bucket(object.bucket).file(filePath).getMetadata();

    // Update Firestore with file metadata
    const fileData = {
      fileId,
      userId,
      folderId: "root",
      name: fileName.split("_").slice(1).join("_"),
      sizeBytes: parseInt(metadata.size),
      mimeType: metadata.contentType,
      storagePath: filePath,
      downloadURL: `https://firebasestorage.googleapis.com/v0/b/${object.bucket}/o/` +
             `${encodeURIComponent(filePath)}?alt=media`,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    await db.collection("files").add(fileData);

    // Update user storage usage
    await updateUserStorageUsage(userId);

    console.log(`File processed successfully: ${fileData.name}`);
    return null;
  } catch (error) {
    console.error("Error processing file upload:", error);
    return null;
  }
});

// File deletion handler
exports.onFileDelete = functions.storage.object().onDelete(async (object) => {
  const filePath = object.name;

  try {
    // Find and delete file document from Firestore
    const filesSnapshot = await db.collection("files")
      .where("storagePath", "==", filePath)
      .get();

    const batch = db.batch();
    filesSnapshot.forEach((doc) => {
      batch.delete(doc.ref);
    });
    await batch.commit();

    // Update user storage usage
    if (filePath.startsWith("users/") && filePath.includes("/files/")) {
      const userId = filePath.split("/")[1];
      await updateUserStorageUsage(userId);
    }

    console.log(`File deleted successfully: ${filePath}`);
    return null;
  } catch (error) {
    console.error("Error processing file deletion:", error);
    return null;
  }
});

// Update user storage usage
async function updateUserStorageUsage(userId) {
  try {
    // Calculate total storage used by user
    const filesSnapshot = await db.collection("files")
      .where("userId", "==", userId)
      .get();

    let totalBytes = 0;
    filesSnapshot.forEach((doc) => {
      totalBytes += doc.data().sizeBytes || 0;
    });

    // Update user document
    await db.collection("users").doc(userId).update({
      usedBytes: totalBytes,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    console.log(`Storage updated for user ${userId}: ${totalBytes} bytes`);
    return totalBytes;
  } catch (error) {
    console.error("Error updating storage usage:", error);
    throw error;
  }
}

// Create user document when new user signs up
exports.createUserDocument = functions.auth.user().onCreate(async (user) => {
  try {
    const userData = {
      email: user.email,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      usedBytes: 0,
      totalBytes: 15 * 1024 * 1024 * 1024, // 15 GB
      isAdmin: false,
      lastActive: admin.firestore.FieldValue.serverTimestamp(),
    };

    await db.collection("users").doc(user.uid).set(userData);
    console.log(`User document created for ${user.email}`);
  } catch (error) {
    console.error("Error creating user document:", error);
  }
});

// Generate share link with expiration
exports.generateShareLink = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError("unauthenticated", "User must be authenticated");
  }

  const { fileId, expiresIn = 24 * 60 * 60 * 1000 } = data;

  try {
    // Get file document
    const fileSnapshot = await db.collection("files")
      .where("fileId", "==", fileId)
      .where("userId", "==", context.auth.uid)
      .get();

    if (fileSnapshot.empty) {
      throw new functions.https.HttpsError("not-found", "File not found");
    }

    const fileDoc = fileSnapshot.docs[0];
    const fileData = fileDoc.data();

    // Generate signed URL
    const bucket = storage.bucket();
    const file = bucket.file(fileData.storagePath);

    const [signedUrl] = await file.getSignedUrl({
      version: "v4",
      action: "read",
      expires: Date.now() + expiresIn,
    });

    return {
      success: true,
      shareUrl: signedUrl,
      expiresAt: new Date(Date.now() + expiresIn),
    };
  } catch (error) {
    console.error("Error generating share link:", error);
    throw new functions.https.HttpsError("internal", "Error generating share link");
  }
});

// Admin function to get system stats
exports.getAdminStats = functions.https.onCall(async (data, context) => {
  // For demo, allow all authenticated users to access admin stats
  if (!context.auth) {
    throw new functions.https.HttpsError("unauthenticated", "User must be authenticated");
  }

  try {
    const usersSnapshot = await db.collection("users").get();
    const filesSnapshot = await db.collection("files").get();

    let totalStorage = 0;
    let activeUsers = 0;
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    usersSnapshot.forEach((doc) => {
      const userData = doc.data();
      totalStorage += userData.usedBytes || 0;

      // Check if user was active in last 24 hours
      if (userData.lastActive && userData.lastActive.toDate() > twentyFourHoursAgo) {
        activeUsers++;
      }
    });

    const stats = {
      totalUsers: usersSnapshot.size,
      totalFiles: filesSnapshot.size,
      totalStorage: totalStorage,
      activeUsers: activeUsers,
      storageLimit: 15 * 1024 * 1024 * 1024 * usersSnapshot.size,
    };

    return stats;
  } catch (error) {
    console.error("Error getting admin stats:", error);
    throw new functions.https.HttpsError("internal", "Error retrieving statistics");
  }
});

// Health check function
exports.healthCheck = functions.https.onRequest(async (req, res) => {
  try {
    // Test database connection
    await db.collection("health").doc("check").set({
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });

    // Test storage connection
    const bucket = storage.bucket();
    await bucket.getFiles({ maxResults: 1 });

    res.status(200).json({
      status: "healthy",
      timestamp: new Date().toISOString(),
      services: {
        firestore: "connected",
        storage: "connected",
      },
    });
  } catch (error) {
    console.error("Health check failed:", error);
    res.status(500).json({
      status: "unhealthy",
      error: error.message,
    });
  }
});
