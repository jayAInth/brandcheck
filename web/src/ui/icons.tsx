/** One icon for each kind of rule and channel, the same on every page. */
import {
  AtSign,
  Ban,
  FileText,
  Globe,
  type LucideIcon,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Quote,
  Scale,
  ScanText,
  AudioLines,
  SpellCheck,
  Tag,
  TextQuote,
  Volume2,
} from "lucide-react";
import type { Kind } from "@/setup/words";

export const KIND_ICONS: Record<Kind, LucideIcon> = {
  banned_terms: Ban,
  naming: SpellCheck,
  required_text: TextQuote,
  address: AtSign,
  sentence_length: ScanText,
  character_limit: Volume2,
  offers: Tag,
  contact: Phone,
  location_name: MapPin,
  required_details: Quote,
  judgement: AudioLines,
};

const CHANNEL_ICONS: Record<string, LucideIcon> = {
  website: Globe,
  social: MessageCircle,
  offer: Tag,
  newsletter: Mail,
  imprint: Scale,
};
export const channelIcon = (c: string) => CHANNEL_ICONS[c] ?? FileText;
