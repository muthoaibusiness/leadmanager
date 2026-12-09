import {
  House, MessageSquareText, Calendar, User, Kanban, CircleUser, ClipboardList, ChartColumn, ChartNoAxesColumn, FileText,
  Megaphone, CircleCheck, Building, LayoutGrid, Package, Users, UserCog, Sparkles, IdCard, Globe, Navigation, Building2,
} from 'lucide-react';
import Mi from './Mi.jsx';

// The navigation icons of the WePro+ UI/UX Guideline v2 (page 33, "Icons"): outlined, 24 grid, 1.75
// stroke, round caps and joins. Keyed by the Material name NAV_META keeps for each page, so a page's
// icon is chosen in one place and every other use of NAV_META.ico (search, tables) is unchanged.
// The size is 1em, so the existing `.sb-it .mi` / `.bnav-it .mi` font-size rules (and each layout's
// own) size these exactly as they size the font icons.
const ICONS = {
  home: House,                    // Home
  forum: MessageSquareText,       // Conversations
  calendar_month: Calendar,       // Calendar
  person_search: User,            // Leads
  view_kanban: Kanban,            // Pipeline
  account_circle: CircleUser,     // Contacts, Profile
  event_note: ClipboardList,      // Sales Activity
  bar_chart: ChartColumn,         // Reports
  analytics: ChartNoAxesColumn,   // Analytics
  description: FileText,          // Reports (performance)
  dynamic_form: Megaphone,        // Facebook Leads
  inbox: CircleCheck,             // Requests (approvals)
  folder: Building,               // Projects
  event_seat: LayoutGrid,         // Booking (the unit grid)
  inventory_2: Package,           // Inventory
  groups: Users,                  // Team
  manage_accounts: UserCog,       // Users
  smart_toy: Sparkles,            // AI Trainer (the spark marks anything the AI made)
  badge: IdCard,                  // Customers
  campaign: Navigation,           // Meta CAPI
  language: Globe,                // Public Project
  corporate_fare: Building2,      // Companies
};

export default function NavIcon({ name }) {
  const Icon = ICONS[name];
  // A page with no drawing yet keeps its font icon rather than showing nothing.
  if (!Icon) return <Mi aria-hidden="true">{name}</Mi>;
  return <Icon className="mi nav-ic" size="1em" strokeWidth={1.75} aria-hidden="true" />;
}
