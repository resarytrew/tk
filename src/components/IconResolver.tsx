import {
  Atom,
  Blocks,
  BookOpen,
  Calculator,
  Compass,
  Dices,
  Dna,
  FlaskConical,
  Globe2,
  GraduationCap,
  HeartHandshake,
  Landmark,
  Languages,
  Laptop,
  Layers,
  Magnet,
  Music,
  Palette,
  PenTool,
  Scale,
  Smile,
  Sparkles,
  Sprout,
  Target,
  Wrench,
} from 'lucide-react';

interface IconResolverProps {
  name: string;
  className?: string;
}

const ICON_MAP: Record<string, typeof Landmark> = {
  Atom,
  Blocks,
  BookOpen,
  Calculator,
  Compass,
  Dices,
  Dna,
  FlaskConical,
  Globe2,
  GraduationCap,
  HeartHandshake,
  Landmark,
  Languages,
  Laptop,
  Layers,
  Magnet,
  Music,
  Palette,
  PenTool,
  Scale,
  Smile,
  Sparkles,
  Sprout,
  Target,
  Wrench,
};

export function IconResolver({ name, className = 'w-5 h-5' }: IconResolverProps) {
  const Icon = ICON_MAP[name] ?? BookOpen;
  return <Icon className={className} aria-hidden="true" />;
}
