import type { OrderSummary } from "@cs/shared";
import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../../lib/cx";
import { formatDate, formatNumber } from "../../lib/format";
import { ORDER_STATUS_LABEL, ORDER_STATUS_TONE, SALES_CHANNEL_LABEL } from "../../lib/labels";
import { Badge } from "../ui/Badge";
import { CheckIcon, ChevronDownIcon, ListIcon, SearchIcon } from "../ui/icons";

export const NO_ORDER_LABEL = "ไม่ระบุคำสั่งซื้อ";

interface Option {
  id: string | null;
  label: string;
  search: string;
  detail: ReactNode;
}

/** Order numbers are matched without spaces or dashes and in upper case, so "bt2610 0142" finds BT2610-0142. */
const normalize = (s: string) => s.toUpperCase().replace(/[\s-]/g, "");

export function OrderStatusBadge({ order }: { order: Pick<OrderSummary, "status" | "status_label"> }) {
  return <Badge tone={ORDER_STATUS_TONE[order.status]}>{order.status_label || ORDER_STATUS_LABEL[order.status]}</Badge>;
}

/**
 * Order combobox (WAI-ARIA combobox with listbox popup). Type or paste an order number to filter, or pick
 * from the list. Keys: ↓/↑ move, Enter selects, Escape closes, Home/End jump.
 */
export function OrderPicker({
  orders,
  loading,
  value,
  onChange,
}: {
  orders: OrderSummary[] | undefined;
  loading: boolean;
  value: string | null;
  onChange: (orderId: string | null) => void;
}) {
  const inputId = useId();
  const listId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const options = useMemo<Option[]>(
    () => [
      {
        id: null,
        label: NO_ORDER_LABEL,
        search: "",
        detail: <span>ใช้เฉพาะข้อมูลกลาง: นโยบายร้าน สินค้า และ FAQ</span>,
      },
      ...(orders ?? []).map((o) => ({
        id: o.id,
        label: o.id,
        search: `${normalize(o.id)} ${o.status_label} ${ORDER_STATUS_LABEL[o.status]} ${SALES_CHANNEL_LABEL[o.channel]}`.toLowerCase(),
        detail: (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <OrderStatusBadge order={o} />
            <span>{formatDate(o.ordered_at)}</span>
            <span>· {SALES_CHANNEL_LABEL[o.channel]}</span>
            <span>· {formatNumber(o.total_thb)} บาท</span>
          </span>
        ),
      })),
    ],
    [orders],
  );

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return options;
    const byNumber = normalize(q);
    return options.filter((o) => o.id !== null && (o.search.includes(byNumber.toLowerCase()) || o.search.includes(q.toLowerCase())));
  }, [options, query]);

  const selectedLabel = value === null ? NO_ORDER_LABEL : value;
  const optionId = (index: number) => `${listId}-opt-${index}`;

  const openList = () => {
    if (open) return;
    setQuery("");
    setOpen(true);
    setActive(Math.max(0, options.findIndex((o) => o.id === value)));
  };

  const close = () => {
    setOpen(false);
    setQuery("");
  };

  const choose = (option: Option | undefined) => {
    if (!option) return;
    onChange(option.id);
    close();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) openList();
        else setActive((i) => Math.min(filtered.length - 1, i + 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        if (!open) openList();
        else setActive((i) => Math.max(0, i - 1));
        break;
      case "Home":
        if (open) {
          event.preventDefault();
          setActive(0);
        }
        break;
      case "End":
        if (open) {
          event.preventDefault();
          setActive(filtered.length - 1);
        }
        break;
      case "Enter":
        if (open) {
          event.preventDefault();
          choose(filtered[active]);
        }
        break;
      case "Escape":
        if (open) {
          event.preventDefault();
          close();
        }
        break;
      case "Tab":
        close();
        break;
    }
  };

  return (
    <div className="relative">
      <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-ink">
        คำสั่งซื้อของลูกค้า
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3">
          {open ? <SearchIcon /> : <ListIcon />}
        </span>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && filtered[active] ? optionId(active) : undefined}
          aria-describedby={hintId}
          autoComplete="off"
          spellCheck={false}
          className="field h-11 pr-10 pl-9 font-medium"
          placeholder={open ? "พิมพ์หรือวางเลขคำสั่งซื้อ เช่น BT2610-0142" : undefined}
          value={open ? query : loading ? "กำลังโหลดคำสั่งซื้อ..." : selectedLabel}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            if (!open) setOpen(true);
          }}
          onClick={openList}
          onFocus={openList}
          onBlur={close}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onMouseDown={(e) => {
            e.preventDefault();
            if (open) close();
            else inputRef.current?.focus();
          }}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-ink-3 hover:text-ink"
        >
          <ChevronDownIcon className={cx("size-4 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      <p id={hintId} className="sr-only">
        พิมพ์หรือวางเลขคำสั่งซื้อเพื่อค้นหา หรือกดลูกศรลงเพื่อเลือกจากรายการ กด Enter เพื่อเลือก
      </p>

      <ul
        id={listId}
        role="listbox"
        aria-label="คำสั่งซื้อล่าสุด"
        hidden={!open}
        className="absolute z-20 mt-1.5 max-h-96 w-full overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-pop"
      >
        {filtered.length === 0 ? (
          <li role="presentation" className="px-3 py-3 text-sm text-ink-3">
            ไม่พบคำสั่งซื้อ “{query.trim()}” ตรวจเลขอีกครั้ง หรือเลือก “{NO_ORDER_LABEL}”
          </li>
        ) : (
          filtered.map((option, index) => {
            const isSelected = option.id === value;
            return (
              <li
                key={option.id ?? "none"}
                id={optionId(index)}
                role="option"
                aria-selected={isSelected}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(option)}
                onMouseMove={() => setActive(index)}
                className={cx(
                  "flex cursor-pointer items-start gap-2 rounded-lg px-3 py-2",
                  index === active ? "bg-subtle" : "",
                  option.id === null && "border-b border-line",
                )}
              >
                <span className="mt-1 w-4 shrink-0 text-accent-ink">{isSelected ? <CheckIcon /> : null}</span>
                <span className="min-w-0">
                  <span className={cx("block text-[15px] font-medium text-ink", option.id !== null && "font-mono")}>{option.label}</span>
                  <span className="block text-xs text-ink-3">{option.detail}</span>
                </span>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
