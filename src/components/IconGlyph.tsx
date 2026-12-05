import {
  Briefcase,
  Calendar,
  Car,
  Dumbbell,
  FileText,
  Film,
  Globe,
  Headphones,
  Mail,
  MapPin,
  MessageCircle,
  Moon,
  Music,
  Navigation,
  Play,
  StickyNote,
  Sun,
  Video,
  Zap,
} from 'lucide-react';

interface IconGlyphProps {
  iconKey: string;
  className?: string;
}

export function IconGlyph({ iconKey, className = 'w-5 h-5' }: IconGlyphProps) {
  switch (iconKey) {
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'moon':
      return <Moon className={className} />;
    case 'car':
      return <Car className={className} />;
    case 'dumbbell':
      return <Dumbbell className={className} />;
    case 'film':
      return <Film className={className} />;
    case 'music':
      return <Music className={className} />;
    case 'play':
      return <Play className={className} />;
    case 'map':
      return <MapPin className={className} />;
    case 'message':
      return <MessageCircle className={className} />;
    case 'mail':
      return <Mail className={className} />;
    case 'calendar':
      return <Calendar className={className} />;
    case 'file':
      return <FileText className={className} />;
    case 'headphones':
      return <Headphones className={className} />;
    case 'sticky':
      return <StickyNote className={className} />;
    case 'navigation':
      return <Navigation className={className} />;
    case 'video':
      return <Video className={className} />;
    case 'sun':
      return <Sun className={className} />;
    case 'zap':
      return <Zap className={className} />;
    default:
      return <Globe className={className} />;
  }
}
