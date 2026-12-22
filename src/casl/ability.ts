import { AbilityBuilder, createMongoAbility, MongoAbility } from "@casl/ability";

export type UserRole = "admin" | "venue_owner" | "coach" | "organizer" | "player";

export type Actions = "manage" | "create" | "read" | "update" | "delete";
export type Subjects =
  | "all"
  | "Dashboard"
  | "User"
  | "Venue"
  | "Booking"
  | "Coach"
  | "CoachSession"
  | "Event"
  | "EventRegistration"
  | "Product"
  | "Order"
  | "Payment"
  | "Admin";

export type AppAbility = MongoAbility<[Actions, Subjects]>;

export function defineAbilityFor(role: UserRole): AppAbility {
  const { can, build } = new AbilityBuilder<AppAbility>(createMongoAbility);

  if (role === "admin") {
    can("manage", "all");
    return build();
  }

  // Common read permissions for authenticated users
  can("read", ["Dashboard", "Venue", "Coach", "Event", "Product"]);
  can(["read", "create", "update"], ["Booking", "CoachSession", "EventRegistration", "Order", "Payment"]);
  can(["read", "update"], "User");

  if (role === "venue_owner") {
    can(["create", "update", "delete"], "Venue");
  }

  if (role === "coach") {
    can(["create", "update"], "Coach");
  }

  if (role === "organizer") {
    can(["create", "update", "delete"], "Event");
  }

  return build();
}
