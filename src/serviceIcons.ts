import {
  BatteryCharging,
  CircleDot,
  ClipboardCheck,
  CloudRain,
  Cog,
  Disc,
  Droplet,
  Filter,
  LifeBuoy,
  type LucideIcon,
  MoveHorizontal,
  Search,
  Thermometer,
  Wind,
  Wrench,
  Zap,
} from 'lucide-react'

const ICONS: Record<string, LucideIcon> = {
  'Oil and filter change': Droplet,
  'Tire rotation': CircleDot,
  'Engine air filter': Filter,
  'Cabin air filter': Wind,
  'Brake fluid': Disc,
  'Engine coolant': Thermometer,
  'Transmission fluid': Cog,
  'Spark plugs': Zap,
  'Multi-point inspection': Search,
  'State inspection': ClipboardCheck,
  'Drive belt inspection': Search,
  'Valve clearance inspection': Search,
  'Timing belt and water pump inspection': Search,
  'New tires': LifeBuoy,
  Battery: BatteryCharging,
  'Brake pads and rotors': Disc,
  'Wiper blades': CloudRain,
  'Wheel alignment': MoveHorizontal,
}

/** Line icon for a tracked service; a wrench for anything else. */
export function serviceIcon(serviceName: string | null): LucideIcon {
  return (serviceName && ICONS[serviceName]) || Wrench
}
