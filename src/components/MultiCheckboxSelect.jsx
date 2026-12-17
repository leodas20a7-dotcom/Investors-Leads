import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export default function MultiCheckboxSelect({
  selected = [],
  onChange,
  options = [],
  placeholder = "Contact Type",
  ariaLabel = "Contact Type",
  searchable = false,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [menuStyle, setMenuStyle] = useState({});
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    if (!open) return;

    function updatePosition() {
      if (!btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const menuWidth = Math.max(rect.width, 200);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 12));
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < 230 && rect.top > spaceBelow;
      setMenuStyle({
        width: `${menuWidth}px`,
        left: `${left}px`,
        ...(openUp
          ? { bottom: `${window.innerHeight - rect.top + 4}px` }
          : { top: `${rect.bottom + 4}px` }),
      });
    }

    updatePosition();
    if (searchable) {
      setTimeout(() => searchRef.current?.focus(), 0);
    }

    function handleClickOutside(e) {
      if (btnRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) {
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

  function toggleOption(val) {
    if (selected.includes(val)) {
      onChange(selected.filter((item) => item !== val));
    } else {
      onChange([...selected, val]);
    }
  }

  const labelText =
    selected.length === 0
      ? placeholder
      : selected.length === 1
      ? options.find((o) => o.value === selected[0])?.label || placeholder
      : `${placeholder} (${selected.length})`;

  const visibleOptions = searchable && query.trim()
    ? options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
    : options;

  return (
    <div className="ss-wrap" onClick={(e) => e.stopPropagation()}>
      <button
        ref={btnRef}
        type="button"
        aria-label={ariaLabel}
        className={`ss-btn${open ? " open" : ""}`}
        onClick={() => {
          setQuery("");
          setOpen((prev) => !prev);
        }}
      >
        <span className={`ss-btn-label${selected.length === 0 ? " placeholder" : ""}`}>
          {labelText}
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
            {searchable && (
              <div className="ss-search-wrap">
                <input
                  ref={searchRef}
                  type="text"
                  className="ss-search"
                  placeholder="Type to search..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            )}
            <div className="ss-options">
              {visibleOptions.length === 0 ? (
                <div className="ss-empty">No matches</div>
              ) : (
                visibleOptions.map((opt) => {
                  const checked = selected.includes(opt.value);
                  return (
                    <label
                      key={opt.value}
                      className={`ss-option ss-check-option${checked ? " selected" : ""}`}
                    >
                      <span className="ss-check-left">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleOption(opt.value)}
                        />
                        <span>{opt.label}</span>
                      </span>
                    </label>
                  );
                })
              )}
              {selected.length > 0 && (
                <button
                  type="button"
                  className="ss-clear-btn"
                  onClick={() => onChange([])}
                >
                  Clear selection
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
