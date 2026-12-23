import { Router, Response } from "express";
import { body } from "express-validator";
import { Product } from "../../models/Product.model";
import { Order } from "../../models/Order.model";
import { Cart } from "../../models/Cart.model";
import { authenticate, AuthRequest } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validate.middleware";
import { ApiError, sendSuccess } from "../../utils/ApiResponse";
import { generateRefCode, logAudit, notifyUser } from "../../utils/helpers";

const router = Router();

router.get("/products", async (req: AuthRequest, res: Response) => {
  const { category, sport, search } = req.query;
  const filter: Record<string, unknown> = { isActive: true };
  if (category) filter.category = new RegExp(String(category), "i");
  if (sport) filter.sportType = new RegExp(String(sport), "i");
  if (search) filter.name = new RegExp(String(search), "i");

  const products = await Product.find(filter)
    .populate("seller", "name email")
    .sort({ createdAt: -1 })
    .lean();
  return sendSuccess(res, products);
});

router.post(
  "/products",
  authenticate,
  [
    body("name").trim().notEmpty().withMessage("Product name is required"),
    body("category").notEmpty().withMessage("Category is required"),
    body("sportType").notEmpty().withMessage("Sport type is required"),
    body("price").isNumeric().withMessage("Price is required"),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const product = await Product.create({ ...req.body, seller: req.user!.id });
    return sendSuccess(res, product, "Product listed", 201);
  }
);

// ─── Cart ─────────────────────────────────────────────────────────────────────
router.get("/cart", authenticate, async (req: AuthRequest, res: Response) => {
  const cart = await Cart.findOne({ user: req.user!.id }).populate("items.product", "name price stock brand");
  return sendSuccess(res, cart || { user: req.user!.id, items: [] });
});

router.post(
  "/cart/items",
  authenticate,
  [body("productId").notEmpty(), body("quantity").isInt({ min: 1 }), validateRequest],
  async (req: AuthRequest, res: Response) => {
    const { productId, quantity } = req.body;
    const product = await Product.findById(productId);
    if (!product || !product.isActive) throw new ApiError(404, "Product not found");

    let cart = await Cart.findOne({ user: req.user!.id });
    if (!cart) {
      cart = await Cart.create({ user: req.user!.id, items: [{ product: productId, quantity }] });
    } else {
      const idx = cart.items.findIndex((i) => String(i.product) === productId);
      if (idx >= 0) {
        cart.items[idx].quantity += quantity;
      } else {
        cart.items.push({ product: productId, quantity });
      }
      await cart.save();
    }

    const populated = await cart.populate("items.product", "name price stock brand");
    return sendSuccess(res, populated, "Cart updated");
  }
);

router.delete("/cart/items/:productId", authenticate, async (req: AuthRequest, res: Response) => {
  const cart = await Cart.findOne({ user: req.user!.id });
  if (cart) {
    cart.items = cart.items.filter((i) => String(i.product) !== req.params.productId);
    await cart.save();
  }
  return sendSuccess(res, cart, "Item removed from cart");
});

router.post(
  "/cart/checkout",
  authenticate,
  [
    body("shippingAddress").trim().notEmpty(),
    body("phone").trim().notEmpty(),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const cart = await Cart.findOne({ user: req.user!.id });
    if (!cart || !cart.items.length) throw new ApiError(400, "Cart is empty");

    const orderItems = [];
    let totalAmount = 0;

    for (const item of cart.items) {
      const product = await Product.findById(item.product);
      if (!product || !product.isActive) throw new ApiError(404, "Product no longer available");
      if (product.stock < item.quantity) throw new ApiError(400, `Insufficient stock for ${product.name}`);

      product.stock -= item.quantity;
      await product.save();

      orderItems.push({
        product: product._id,
        name: product.name,
        price: product.price,
        quantity: item.quantity,
      });
      totalAmount += product.price * item.quantity;
    }

    const order = await Order.create({
      orderNumber: generateRefCode("ORD"),
      buyer: req.user!.id,
      items: orderItems,
      totalAmount,
      fulfillmentType: req.body.fulfillmentType || "delivery",
      shippingAddress: req.body.shippingAddress,
      phone: req.body.phone,
    });

    cart.items = [];
    await cart.save();

    await notifyUser(
      req.user!.id,
      "order_confirmed",
      "Order Placed",
      `Order ${order.orderNumber} for NPR ${totalAmount} has been placed.`,
      { orderId: order._id }
    );

    return sendSuccess(res, order, "Checkout complete", 201);
  }
);

// ─── Orders ───────────────────────────────────────────────────────────────────
router.get("/orders", authenticate, async (req: AuthRequest, res: Response) => {
  const filter = req.user!.role === "admin" ? {} : { buyer: req.user!.id };
  const orders = await Order.find(filter)
    .populate("buyer", "name email phone")
    .sort({ createdAt: -1 })
    .lean();
  return sendSuccess(res, orders);
});

router.post(
  "/orders",
  authenticate,
  [
    body("items").isArray({ min: 1 }).withMessage("At least one item is required"),
    body("shippingAddress").trim().notEmpty().withMessage("Shipping address is required"),
    body("phone").trim().notEmpty().withMessage("Phone is required"),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const { items, shippingAddress, phone, fulfillmentType } = req.body as {
      items: { productId: string; quantity: number }[];
      shippingAddress: string;
      phone: string;
      fulfillmentType?: "delivery" | "pickup";
    };

    const orderItems = [];
    let totalAmount = 0;

    for (const item of items) {
      const product = await Product.findById(item.productId);
      if (!product || !product.isActive) {
        throw new ApiError(404, `Product ${item.productId} not found`);
      }
      if (product.stock < item.quantity) {
        throw new ApiError(400, `Insufficient stock for ${product.name}`);
      }
      product.stock -= item.quantity;
      await product.save();

      orderItems.push({
        product: product._id,
        name: product.name,
        price: product.price,
        quantity: item.quantity,
      });
      totalAmount += product.price * item.quantity;
    }

    const order = await Order.create({
      orderNumber: generateRefCode("ORD"),
      buyer: req.user!.id,
      items: orderItems,
      totalAmount,
      fulfillmentType: fulfillmentType || "delivery",
      shippingAddress,
      phone,
    });

    await notifyUser(
      req.user!.id,
      "order_confirmed",
      "Order Placed",
      `Order ${order.orderNumber} for NPR ${totalAmount} has been placed.`,
      { orderId: order._id }
    );

    return sendSuccess(res, order, "Order placed", 201);
  }
);

router.patch(
  "/orders/:id/status",
  authenticate,
  [
    body("status")
      .isIn(["pending", "confirmed", "processing", "ready_for_pickup", "shipped", "delivered", "cancelled"])
      .withMessage("Invalid order status"),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const order = await Order.findById(req.params.id);
    if (!order) throw new ApiError(404, "Order not found");

    const isOwnerBuyer = String(order.buyer) === req.user!.id;
    if (req.user!.role !== "admin" && !(isOwnerBuyer && req.body.status === "cancelled")) {
      throw new ApiError(403, "Not allowed to update this order status");
    }

    order.status = req.body.status;
    await order.save();

    await notifyUser(
      order.buyer,
      "order_confirmed",
      `Order ${req.body.status.replace(/_/g, " ")}`,
      `Your order ${order.orderNumber} status is now ${req.body.status.replace(/_/g, " ")}.`,
      { orderId: order._id }
    );

    await logAudit({
      actor: req.user!.id,
      action: `order.${req.body.status}`,
      entityType: "Order",
      entityId: String(order._id),
      details: { orderNumber: order.orderNumber, status: req.body.status },
    });

    return sendSuccess(res, order, `Order ${req.body.status}`);
  }
);

export default router;
