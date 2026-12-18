const {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");
const { config } = require("dotenv");
const sharp = require("sharp");

config();

const s3Client = new S3Client({
  region: process.env.PROJECT_AWS_REGION,
  credentials: {
    accessKeyId: process.env.PROJECT_AWS_ACCESS_KEY,
    secretAccessKey: process.env.PROJECT_AWS_SECRET_KEY,
  },
});

async function uploadFileToS3(route, file) {
  try {
    const uploadParams = {
      Bucket: process.env.PROJECT_S3_BUCKET_NAME,
      Key: route,
      Body: file.buffer,
      ContentType: file.mimetype,
      ACL: "public-read",
    };

    const command = new PutObjectCommand(uploadParams);
    await s3Client.send(command);
    const fileUrl = `https://${process.env.PROJECT_S3_BUCKET_NAME}.s3.${process.env.PROJECT_AWS_REGION}.amazonaws.com/${route}`;

    return {
      id: route,
      url: fileUrl,
    };
  } catch (error) {
    throw new Error(error);
  }
}

const WEBP_SOURCE_TYPES = new Set(["image/png", "image/jpeg", "image/jpg"]);

// For pictures shown on the site (listing logos and photos; news, blog, event and place
// pictures). Not for documents. Saves the original exactly as uploadFileToS3 does,
// then (for PNG/JPEG) a smaller WebP copy in a "webp" sub-folder next to it, and returns
// the copy's link with the original's id. The copy gets a unique name per upload: the
// original keeps its uploaded file name, so re-uploading "logo.png" replaces it at the
// same address, and a reused copy name could keep showing the old picture from browser
// caches. If the copy can't be made, or isn't smaller, the original link is returned,
// exactly as before. Same as uploadImageWithWebpCopy in the Nomads backend.
async function uploadImageWithWebpCopy(route, file) {
  const original = await uploadFileToS3(route, file);
  if (!WEBP_SOURCE_TYPES.has(file?.mimetype)) return original;

  try {
    const slash = route.lastIndexOf("/");
    const base = route.slice(slash + 1).replace(/\.[^.]+$/, "") || "image";
    const webpRoute = `${route.slice(0, slash)}/webp/${base}-${Date.now()}.webp`;
    // rotate() turns phone photos the right way up (from their orientation tag).
    const webp = await sharp(file.buffer)
      .rotate()
      .webp({ quality: 85, effort: 4, smartSubsample: true })
      .toBuffer();
    if (webp.length >= file.buffer.length) return original;

    const copy = await uploadFileToS3(webpRoute, {
      buffer: webp,
      mimetype: "image/webp",
    });
    return { id: original.id, url: copy.url };
  } catch (error) {
    console.error(`WebP copy failed for ${route}: ${error.message}`);
    return original;
  }
}

async function deleteFileFromS3ByUrl(fileUrl) {
  const urlObj = new URL(fileUrl);
  const key = decodeURIComponent(urlObj.pathname.slice(1));

  // Step 2: Prepare and send the delete command
  const deleteParams = {
    Bucket: process.env.PROJECT_S3_BUCKET_NAME,
    Key: key,
  };

  const command = new DeleteObjectCommand(deleteParams);
  await s3Client.send(command);

  return { success: true, message: "File deleted successfully" };
}

module.exports = {
  uploadFileToS3,
  uploadImageWithWebpCopy,
  deleteFileFromS3ByUrl,
};
