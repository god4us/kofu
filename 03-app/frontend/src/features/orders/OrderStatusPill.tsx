import { Badge } from "@/components/ui/Badge";
import { type OrderStatus } from "@/services/schemas";
import { ORDER_STATUS_META } from "./orderHelpers";

export interface OrderStatusPillProps {
  status: OrderStatus;
  compact?: boolean;
  className?: string;
}

export function OrderStatusPill({
  status,
  compact = false,
  className = "",
}: OrderStatusPillProps) {
  const meta = ORDER_STATUS_META[status];
  return (
    <Badge variant={meta.variant} className={className}>
      {compact ? meta.shortLabel : meta.label}
    </Badge>
  );
}
