// FICTIONAL DEMONSTRATION DATA — for visual development only.
// Every business, person, address and job below is invented. Nothing here is read from or
// written to a database. Only src/lib/data/business.server.ts may import this file: it runs on the server and
// returns these records solely to active members of the designated demo business.
import type { ActivityItem, Customer, Employee, Job, UpcomingWork, Workspace } from "./types";

export const demoWorkspace: Workspace = {
  business: {
    id: "demo-business",
    name: "Ridgeline Home Services",
    trade: "Plumbing, heating & electrical",
    location: "Cedar Falls, IA",
    phone: "(555) 010-0142",
    email: "office@ridgeline.example",
  },
  user: {
    id: "demo-user",
    name: "Alex Morgan",
    email: "alex@ridgeline.example",
    role: "Owner",
  },
  isDemo: true,
};

export const demoJobs: Job[] = [
  { id: "j-1048", number: "J-1048", title: "Water heater replacement", customer: "Hartwell Residence", status: "in_progress", assignee: "Dana Whitfield", scheduledFor: "Today, 8:00 AM", scheduledStart: null },
  { id: "j-1047", number: "J-1047", title: "Panel upgrade to 200A", customer: "Oakmont Dental", status: "in_progress", assignee: "Marcus Lee", scheduledFor: "Today, 9:30 AM", scheduledStart: null },
  { id: "j-1046", number: "J-1046", title: "Furnace tune-up", customer: "Priya Nair", status: "scheduled", assignee: "Sam Ortega", scheduledFor: "Today, 1:00 PM", scheduledStart: null },
  { id: "j-1045", number: "J-1045", title: "Kitchen sink rough-in", customer: "Bellamy Builders", status: "scheduled", assignee: "Dana Whitfield", scheduledFor: "Tomorrow, 8:00 AM", scheduledStart: null },
  { id: "j-1044", number: "J-1044", title: "Sump pump install", customer: "Tom Rasmussen", status: "on_hold", assignee: "Unassigned", scheduledFor: "Awaiting parts", scheduledStart: null },
  { id: "j-1043", number: "J-1043", title: "Rooftop unit service", customer: "Lakeside Bakery", status: "in_progress", assignee: "Jo Kessler", scheduledFor: "Today, 10:00 AM", scheduledStart: null },
  { id: "j-1042", number: "J-1042", title: "Bathroom remodel wiring", customer: "Bellamy Builders", status: "scheduled", assignee: "Marcus Lee", scheduledFor: "Thu, 9:00 AM", scheduledStart: null },
  { id: "j-1041", number: "J-1041", title: "Drain line camera inspection", customer: "Hartwell Residence", status: "completed", assignee: "Sam Ortega", scheduledFor: "Yesterday", scheduledStart: null },
  { id: "j-1040", number: "J-1040", title: "Thermostat replacement", customer: "Priya Nair", status: "completed", assignee: "Jo Kessler", scheduledFor: "Yesterday", scheduledStart: null },
  { id: "j-1039", number: "J-1039", title: "Exterior lighting repair", customer: "Oakmont Dental", status: "completed", assignee: "Marcus Lee", scheduledFor: "Mon", scheduledStart: null },
  { id: "j-1038", number: "J-1038", title: "Gas line pressure test", customer: "Lakeside Bakery", status: "scheduled", assignee: "Dana Whitfield", scheduledFor: "Fri, 7:30 AM", scheduledStart: null },
  { id: "j-1037", number: "J-1037", title: "Outdoor spigot repair", customer: "Tom Rasmussen", status: "completed", assignee: "Sam Ortega", scheduledFor: "Last Fri", scheduledStart: null },
];

export const demoCustomers: Customer[] = [
  { id: "c-1", name: "Joan Hartwell", company: "Hartwell Residence", phone: "(555) 010-0111", email: "joan@hartwell.example", city: "Cedar Falls", isActive: true },
  { id: "c-2", name: "Dr. Neil Oakes", company: "Oakmont Dental", phone: "(555) 010-0127", email: "office@oakmontdental.example", city: "Waterloo", isActive: true },
  { id: "c-3", name: "Priya Nair", company: "", phone: "(555) 010-0133", email: "priya.nair@mail.example", city: "Cedar Falls", isActive: true },
  { id: "c-4", name: "Chris Bellamy", company: "Bellamy Builders", phone: "(555) 010-0158", email: "chris@bellamybuilders.example", city: "Hudson", isActive: true },
  { id: "c-5", name: "Tom Rasmussen", company: "", phone: "(555) 010-0164", email: "", city: "Evansdale", isActive: false },
  { id: "c-6", name: "Mina Castillo", company: "Lakeside Bakery", phone: "(555) 010-0179", email: "mina@lakesidebakery.example", city: "Waterloo", isActive: true },
];

export const demoEmployees: Employee[] = [
  { id: "e-1", name: "Dana Whitfield", role: "Lead plumber", phone: "(555) 010-0201", status: "On site" },
  { id: "e-2", name: "Marcus Lee", role: "Electrician", phone: "(555) 010-0202", status: "On site" },
  { id: "e-3", name: "Sam Ortega", role: "HVAC technician", phone: "(555) 010-0203", status: "Available" },
  { id: "e-4", name: "Jo Kessler", role: "HVAC technician", phone: "(555) 010-0204", status: "On site" },
  { id: "e-5", name: "Renee Abbott", role: "Office coordinator", phone: "(555) 010-0205", status: "Off today" },
];

export const demoActivity: ActivityItem[] = [
  { id: "a-1", actor: "Dana Whitfield", description: "started J-1048 Water heater replacement", time: "25 min ago" },
  { id: "a-2", actor: "Renee Abbott", description: "scheduled J-1045 Kitchen sink rough-in for tomorrow", time: "1 hr ago" },
  { id: "a-3", actor: "Sam Ortega", description: "completed J-1041 Drain line camera inspection", time: "Yesterday" },
  { id: "a-4", actor: "Alex Morgan", description: "put J-1044 Sump pump install on hold", time: "Yesterday" },
  { id: "a-5", actor: "Renee Abbott", description: "added customer Lakeside Bakery", time: "2 days ago" },
];

export const demoUpcoming: UpcomingWork[] = [
  { id: "u-1", title: "Furnace tune-up", customer: "Priya Nair", when: "Today, 1:00 PM", crew: "Sam Ortega", location: "Cedar Falls" },
  { id: "u-2", title: "Kitchen sink rough-in", customer: "Bellamy Builders", when: "Tomorrow, 8:00 AM", crew: "Dana Whitfield", location: "Hudson" },
  { id: "u-3", title: "Bathroom remodel wiring", customer: "Bellamy Builders", when: "Thu, 9:00 AM", crew: "Marcus Lee", location: "Hudson" },
  { id: "u-4", title: "Gas line pressure test", customer: "Lakeside Bakery", when: "Fri, 7:30 AM", crew: "Dana Whitfield", location: "Waterloo" },
];
