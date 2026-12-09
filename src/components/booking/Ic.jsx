import {
  X, ArrowLeft, Search, SearchX, MousePointerClick, Info, Building2, Eye, FileUp, CircleCheck, Lock, LockOpen, MapPin,
  ChartNoAxesCombined, Inbox, ChevronDown, ChevronLeft, ChevronRight, LayoutGrid, Pencil, FileText, Check, Plus,
  ChartPie, FolderOpen, Hourglass, UserCheck, BadgeCheck, CalendarX, Clock, ThumbsDown,
} from 'lucide-react';
import Mi from '../Mi.jsx';

// The Booking pages' icons: the same outlined set as the sidebar (UI/UX Guideline v2: 24 grid,
// 1.75 stroke, round caps), keyed by the Material name each call site already passes, so a
// call site is `<Ic>close</Ic>` exactly like `<Mi>close</Mi>`. A name with no drawing here
// keeps its font icon, so nothing ever renders blank.
const ICONS = {
  close: X, arrow_back: ArrowLeft, search: Search, search_off: SearchX, touch_app: MousePointerClick, info: Info,
  apartment: Building2, visibility: Eye, upload_file: FileUp, task_alt: CircleCheck, check_circle: CircleCheck,
  lock: Lock, lock_open: LockOpen, location_on: MapPin, insights: ChartNoAxesCombined, inbox: Inbox,
  expand_more: ChevronDown, chevron_left: ChevronLeft, chevron_right: ChevronRight, event_seat: LayoutGrid,
  edit: Pencil, description: FileText, check: Check, add: Plus,
  pie_chart: ChartPie, folder_open: FolderOpen, hourglass_top: Hourglass, real_estate_agent: UserCheck, verified: BadgeCheck, event_busy: CalendarX, schedule: Clock, thumb_down: ThumbsDown,
};

export default function Ic({ children, className = '', style, ...rest }) {
  const Icon = ICONS[children];
  if (!Icon) return <Mi className={className} style={style} {...rest}>{children}</Mi>;
  return <Icon className={`mi nav-ic${className ? ' ' + className : ''}`} style={style} size="1em" strokeWidth={1.75} aria-hidden="true" {...rest} />;
}
