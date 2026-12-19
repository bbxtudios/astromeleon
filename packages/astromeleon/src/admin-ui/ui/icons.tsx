import {
  AlignLeft, Anchor, Armchair, Award, Bell, BookOpen, Box, Briefcase, Building2, Calendar, Camera,
  ChartColumn, ChevronsUpDown, Clock, Cloud, CodeXml, Coffee, Columns3, Compass, CreditCard, Dumbbell,
  Euro, File, FileText, Flag, Flame, Folder, GalleryHorizontal, Gift, Globe, GraduationCap,
  Grid2x2, Hammer, HandHelping, Heading, Heart, House, Image, Images, Layers, LayoutDashboard,
  LayoutTemplate, Leaf, Lightbulb, Link, List, ListTree, Lock, Mail, Map, MapPin, Megaphone, Menu,
  MessageSquare, Minus, Mountain, MousePointerClick, Music, Navigation, Newspaper, Package, Palette,
  PanelsTopLeft, PawPrint, Phone, Play, Plane, Puzzle, Quote, RefreshCw, Rocket, Rows3, Ruler, Scissors,
  Search, Settings, Share2, ShieldCheck, ShoppingBag, ShoppingCart, Sparkles, Square, Star,
  Stethoscope, Store, Sun, Table, Tag, Target, Ticket, Timer, ToggleLeft, TrendingUp, Trophy, Truck,
  Type, User, Users, Utensils, Video, Wallet, Wine, Wrench, Zap, type LucideIcon,
} from 'lucide-react';

/** Iconos que se pueden usar por nombre en `icon` desde la configuración. */
const ICONS: Record<string, LucideIcon> = {
  'align-left': AlignLeft, anchor: Anchor, armchair: Armchair, award: Award, bell: Bell,
  book: BookOpen, box: Box, briefcase: Briefcase, building: Building2, button: MousePointerClick,
  calendar: Calendar, camera: Camera, chart: ChartColumn, accordion: ChevronsUpDown, clock: Clock,
  cloud: Cloud, code: CodeXml, coffee: Coffee, columns: Columns3, compass: Compass,
  'credit-card': CreditCard, dumbbell: Dumbbell, euro: Euro, file: File, 'file-text': FileText,
  flag: Flag, flame: Flame, folder: Folder, carousel: GalleryHorizontal, gift: Gift, globe: Globe,
  graduation: GraduationCap, grid: Grid2x2, hammer: Hammer, hands: HandHelping, heading: Heading,
  heart: Heart, home: House, image: Image, images: Images, gallery: Images, layers: Layers,
  dashboard: LayoutDashboard, layout: LayoutTemplate, leaf: Leaf, lightbulb: Lightbulb, link: Link,
  list: List, tree: ListTree, lock: Lock, mail: Mail, map: Map, 'map-pin': MapPin,
  megaphone: Megaphone, menu: Menu, message: MessageSquare, minus: Minus, separator: Minus,
  mountain: Mountain, music: Music, navigation: Navigation, newspaper: Newspaper, package: Package,
  palette: Palette, panels: PanelsTopLeft, paw: PawPrint, phone: Phone, play: Play, plane: Plane,
  puzzle: Puzzle, quote: Quote, refresh: RefreshCw, rocket: Rocket, rows: Rows3, section: Rows3, ruler: Ruler,
  scissors: Scissors, search: Search, settings: Settings, share: Share2, shield: ShieldCheck,
  bag: ShoppingBag, cart: ShoppingCart, sparkles: Sparkles, square: Square, star: Star,
  stethoscope: Stethoscope, store: Store, sun: Sun, table: Table, tag: Tag, target: Target,
  ticket: Ticket, timer: Timer, toggle: ToggleLeft, trending: TrendingUp, trophy: Trophy,
  truck: Truck, text: Type, type: Type, user: User, users: Users, utensils: Utensils, video: Video,
  wallet: Wallet, wine: Wine, wrench: Wrench, zap: Zap,
};

/** Nombre de icono, emoji, SVG en línea o ruta a una imagen. */
export function Icon({ name, fallback = 'box', size = 18 }: { name?: string; fallback?: string; size?: number }) {
  const value = name || fallback;
  const Lucide = ICONS[value];
  if (Lucide) return <Lucide size={size} strokeWidth={1.75} aria-hidden className="flex-none" />;
  if (value.startsWith('<svg')) {
    return (
      <span
        aria-hidden
        className="inline-grid flex-none place-items-center [&>svg]:size-full"
        style={{ width: size, height: size }}
        // Viene de la configuración de la web, no de quien edita.
        dangerouslySetInnerHTML={{ __html: value }}
      />
    );
  }
  if (/^(\/|https?:)/.test(value)) {
    return <img src={value} alt="" width={size} height={size} className="flex-none object-contain" />;
  }
  // Un nombre que no existe no debe salir como texto suelto.
  const Fallback = ICONS[fallback] ?? Box;
  if (/^[a-z][a-z0-9-]+$/.test(value)) return <Fallback size={size} strokeWidth={1.75} aria-hidden className="flex-none" />;
  return (
    <span aria-hidden className="inline-grid flex-none place-items-center leading-none" style={{ width: size, height: size, fontSize: size * 0.9 }}>
      {value}
    </span>
  );
}
