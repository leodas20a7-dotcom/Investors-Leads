import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export default function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = "Select...",
  inline = false,
  ariaLabel,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [focusedIdx, setFocusedIdx] = useState(0);
  const [menuStyle, setMenuStyle] = useState({});
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const searchRef = useRef(null);

  const normalized = useMemo(
    () =>
      options.map((opt) =>
        typeof opt === "string" ? { value: opt, label: opt } : opt
      ),
    [options]
  );

  const selectedOption = normalized.find((o) => o.value === value);
  const displayLabel = selectedOption ? selectedOption.label : placeholder;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalized;
    return normalized.filter((o) => o.label.toLowerCase().includes(q));
  }, [normalized, query]);

  useEffect(() => {
    if (!open) return;

    function updatePosition() {
      if (!btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const menuWidth = Math.max(rect.width, 200);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 12));
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < 260 && rect.top > spaceBelow;
      setMenuStyle({
        width: `${menuWidth}px`,
        left: `${left}px`,
        ...(openUp
          ? { bottom: `${window.innerHeight - rect.top + 4}px` }
          : { top: `${rect.bottom + 4}px` }),
      });
    }

    updatePosition();
    if (window.innerWidth > 768) {
      setTimeout(() => searchRef.current?.focus(), 0);
    }

    function handleClickOutside(e) {
      if (
        btnRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
    }

    function handleScroll(e) {
      if (menuRef.current?.contains(e.target)) return;
      setOpen(false);
    }

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", handleScroll, true);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", handleScroll, true);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open]);

  function handleSelect(val) {
    setOpen(false);
    setQuery("");
    if (val !== value) onChange(val);
  }

  function handleKeyDown(e) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocusedIdx((prev) => Math.min(prev + 1, Math.max(filtered.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setFocusedIdx((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filtered[focusedIdx] || filtered[0];
      if (target) handleSelect(target.value);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div
      className={`ss-wrap${inline ? " ss-inline" : ""}`}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={btnRef}
        type="button"
        aria-label={ariaLabel}
        className={`ss-btn${open ? " open" : ""}`}
        onClick={() => {
          setQuery("");
          setFocusedIdx(0);
          setOpen((prev) => !prev);
        }}
      >
        <span className={`ss-btn-label${!value ? " placeholder" : ""}`}>
          {displayLabel}
        </span>
        <span className="ss-chevron">&#9662;</span>
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="ss-menu"
            style={menuStyle}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ss-search-wrap">
              <input
                ref={searchRef}
                type="text"
                className="ss-search"
                placeholder="Type to search..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setFocusedIdx(0);
                }}
                onKeyDown={handleKeyDown}
              />
            </div>
            <div className="ss-options">
              {filtered.length === 0 ? (
                <div className="ss-empty">No matches</div>
              ) : (
                filtered.map((opt, idx) => {
                  const isSel = opt.value === value;
                  const isFoc = idx === focusedIdx;
                  return (
                    <div
                      key={opt.value + "::" + opt.label}
                      className={`ss-option${isSel ? " selected" : ""}${isFoc ? " focused" : ""}`}
                      onClick={() => handleSelect(opt.value)}
                    >
                      <span>{opt.label}</span>
                      {isSel && <span>&#10003;</span>}
                    </div>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
