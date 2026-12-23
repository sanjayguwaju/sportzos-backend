import mongoose from "mongoose";
import { connectDatabase } from "../config/database";
import { User } from "../models/User.model";
import { Venue } from "../models/Venue.model";
import { Coach } from "../models/Coach.model";
import { Event } from "../models/Event.model";
import { Product } from "../models/Product.model";
import { Booking } from "../models/Booking.model";
import { Payment } from "../models/Payment.model";
import { CoachSession } from "../models/CoachSession.model";
import { EventRegistration } from "../models/EventRegistration.model";
import { Order } from "../models/Order.model";
import { Cart } from "../models/Cart.model";
import { Refund } from "../models/Refund.model";
import { Settlement } from "../models/Settlement.model";
import { Notification } from "../models/Notification.model";
import { Review } from "../models/Review.model";
import { AuditLog } from "../models/AuditLog.model";
import logger from "../config/logger";

async function clearAll() {
  await Promise.all([
    User.deleteMany({}),
    Venue.deleteMany({}),
    Coach.deleteMany({}),
    CoachSession.deleteMany({}),
    Event.deleteMany({}),
    EventRegistration.deleteMany({}),
    Product.deleteMany({}),
    Cart.deleteMany({}),
    Order.deleteMany({}),
    Booking.deleteMany({}),
    Payment.deleteMany({}),
    Refund.deleteMany({}),
    Settlement.deleteMany({}),
    Notification.deleteMany({}),
    Review.deleteMany({}),
    AuditLog.deleteMany({}),
  ]);
}

async function seed() {
  await connectDatabase();

  if (process.argv.includes("--clear")) {
    await clearAll();
    logger.info("Cleared all SportzOS collections.");
    await mongoose.disconnect();
    return;
  }

  await clearAll();

  const [admin, owner, coachUser, organizer, player] = await User.create([
    {
      name: "Admin User",
      email: "admin@sme.com",
      phone: "9800000001",
      password: "password123",
      role: "admin",
      city: "Kathmandu",
    },
    {
      name: "Ramesh Thapa",
      email: "owner@sme.com",
      phone: "9800000002",
      password: "password123",
      role: "venue_owner",
      city: "Kathmandu",
    },
    {
      name: "Sita Gurung",
      email: "coach@sme.com",
      phone: "9800000003",
      password: "password123",
      role: "coach",
      city: "Lalitpur",
    },
    {
      name: "Bikash Shrestha",
      email: "organizer@sme.com",
      phone: "9800000004",
      password: "password123",
      role: "organizer",
      city: "Pokhara",
    },
    {
      name: "Aarav Maharjan",
      email: "player@sme.com",
      phone: "9800000005",
      password: "password123",
      role: "player",
      city: "Kathmandu",
    },
  ]);

  const venues = await Venue.create([
    {
      owner: owner._id,
      name: "Kathmandu Futsal Arena",
      description: "FIFA-grade artificial turf with floodlights, parking, and cafe.",
      sportTypes: ["Futsal", "Football"],
      address: "Jhamsikhel, Lalitpur",
      city: "Lalitpur",
      phone: "9801112233",
      amenities: ["Parking", "Floodlights", "Changing Room", "Drinking Water", "Cafe"],
      hourlyRate: 1800,
      resources: [
        { name: "Court A (5v5)", sportType: "Futsal", hourlyRate: 1800, capacity: 10 },
        { name: "Court B (7v7)", sportType: "Futsal", hourlyRate: 2500, capacity: 14 },
      ],
      status: "approved",
      rating: 4.8,
    },
    {
      owner: owner._id,
      name: "Himalayan Badminton Hub",
      description: "Wooden & synthetic BWF-standard indoor badminton courts.",
      sportTypes: ["Badminton"],
      address: "Baneshwor, Kathmandu",
      city: "Kathmandu",
      phone: "9802223344",
      amenities: ["Indoor", "Wooden Floor", "Shower", "Locker"],
      hourlyRate: 900,
      resources: [
        { name: "Court 1", sportType: "Badminton", hourlyRate: 900, capacity: 4 },
        { name: "Court 2", sportType: "Badminton", hourlyRate: 900, capacity: 4 },
      ],
      status: "approved",
      rating: 4.6,
    },
    {
      owner: owner._id,
      name: "Pokhara Lakeside Cricket Nets",
      description: "Outdoor bowling machine and turf practice pitches.",
      sportTypes: ["Cricket"],
      address: "Lakeside, Pokhara",
      city: "Pokhara",
      phone: "9803334455",
      amenities: ["Bowling Machine", "Parking", "Equipment Rental"],
      hourlyRate: 1500,
      resources: [{ name: "Turf Net 1", sportType: "Cricket", hourlyRate: 1500, capacity: 8 }],
      status: "pending",
      rating: 4.5,
    },
  ]);

  await Coach.create([
    {
      user: coachUser._id,
      bio: "AFC C-Licensed Futsal & Football coach with 8 years of youth and senior academy experience.",
      sports: ["Futsal", "Football"],
      experienceYears: 8,
      hourlyRate: 1200,
      city: "Lalitpur",
      certifications: ["AFC C License", "First Aid Certified"],
      availability: ["Morning (6AM - 9AM)", "Evening (4PM - 8PM)"],
      rating: 4.9,
      isVerified: true,
    },
  ]);

  await Event.create([
    {
      organizer: organizer._id,
      title: "Kathmandu Valley Futsal Cup 2026",
      description: "32-team knockout futsal championship with cash prizes and trophies.",
      sportType: "Futsal",
      venueName: "Kathmandu Futsal Arena",
      city: "Lalitpur",
      startDate: new Date(Date.now() + 14 * 86400000),
      endDate: new Date(Date.now() + 16 * 86400000),
      registrationDeadline: new Date(Date.now() + 10 * 86400000),
      ticketPrice: 3500,
      maxParticipants: 32,
      registeredCount: 12,
      prizePool: "NPR 150,000",
      status: "upcoming",
    },
    {
      organizer: organizer._id,
      title: "Open Badminton Doubles Smash",
      description: "Weekend open doubles tournament for amateur and semi-pro players.",
      sportType: "Badminton",
      venueName: "Himalayan Badminton Hub",
      city: "Kathmandu",
      startDate: new Date(Date.now() + 21 * 86400000),
      endDate: new Date(Date.now() + 22 * 86400000),
      registrationDeadline: new Date(Date.now() + 18 * 86400000),
      ticketPrice: 1200,
      maxParticipants: 48,
      registeredCount: 18,
      prizePool: "NPR 50,000",
      status: "upcoming",
    },
  ]);

  await Product.create([
    {
      seller: owner._id,
      name: "Pro Futsal Turf Shoes",
      description: "Lightweight non-marking rubber sole shoes built for artificial turf.",
      category: "Footwear",
      sportType: "Futsal",
      price: 4200,
      stock: 15,
      brand: "Kipsta",
    },
    {
      seller: owner._id,
      name: "Carbon Fiber Badminton Racket",
      description: "Ultra-light 82g racket with high-tension stringing.",
      category: "Equipment",
      sportType: "Badminton",
      price: 5500,
      stock: 10,
      brand: "Yonex",
    },
    {
      seller: owner._id,
      name: "Match Grade Football (Size 5)",
      description: "Thermally bonded seamless match ball.",
      category: "Balls",
      sportType: "Football",
      price: 2800,
      stock: 25,
      brand: "Nivia",
    },
  ]);

  const booking = await Booking.create({
    bookingNumber: "BK-SEED01",
    user: player._id,
    venue: venues[0]._id,
    resourceName: "Court A (5v5)",
    sportType: "Futsal",
    date: new Date().toISOString().slice(0, 10),
    startTime: "18:00",
    endTime: "19:00",
    totalAmount: 1800,
    platformFee: 90,
    netAmount: 1710,
    status: "confirmed",
    paymentStatus: "paid",
  });

  await Payment.create({
    user: player._id,
    payee: owner._id,
    referenceType: "booking",
    referenceId: booking._id,
    provider: "esewa",
    amount: 1800,
    platformFee: 90,
    netAmount: 1710,
    transactionId: "TXN-ESEWA-SEED001",
    status: "completed",
  });

  logger.info("Seeded SME database successfully!");
  logger.info("Demo credentials (password: password123):");
  logger.info("  admin@sme.com (admin)");
  logger.info("  owner@sme.com (venue_owner)");
  logger.info("  coach@sme.com (coach)");
  logger.info("  organizer@sme.com (organizer)");
  logger.info("  player@sme.com (player)");

  await mongoose.disconnect();
}

seed().catch((err) => {
  logger.error("Seed failed:", err);
  process.exit(1);
});
