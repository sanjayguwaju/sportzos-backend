import { Router, Response } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { authenticate, AuthRequest } from "../../middleware/auth.middleware";
import { env } from "../../config/env";
import { ApiError, sendSuccess } from "../../utils/ApiResponse";

const uploadDir = path.resolve(process.cwd(), "public/uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new ApiError(400, "Only JPG, PNG, WebP, and PDF files are allowed"));
  },
});

const router = Router();

router.post("/", authenticate, upload.single("file"), (req: AuthRequest, res: Response) => {
  if (!req.file) throw new ApiError(400, "No file uploaded");

  const relativePath = `/uploads/${req.file.filename}`;
  return sendSuccess(
    res,
    {
      filename: req.file.filename,
      originalName: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size,
      url: `${env.PUBLIC_API_URL}${relativePath}`,
      path: relativePath,
    },
    "File uploaded",
    201
  );
});

export default router;
