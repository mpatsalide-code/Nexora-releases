import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Loader2, Search, X } from 'lucide-react';
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';

const AnimatedSearchField = forwardRef(function AnimatedSearchField({
  value,
  onChange,
  placeholder,
  ariaLabel = placeholder,
  isSearching = false,
  variant = 'compact',
  autoFocus = false,
  shortcutHint = '',
  onSubmit,
  onEscape,
}, forwardedRef) {
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef(null);
  const reduceMotion = useReducedMotion();
  const isPageField = variant === 'page';
  const isExpanded = isPageField || isFocused || Boolean(value);
  useImperativeHandle(forwardedRef, () => inputRef.current);

  const clear = () => {
    onChange({ target: { value: '' } });
    inputRef.current?.focus();
  };

  return (
    <motion.label
      className={`nexora-search-field is-${variant} ${isExpanded ? 'is-expanded' : ''} ${isSearching ? 'is-searching' : ''}`}
      initial={false}
      animate={{ width: isPageField ? '100%' : isExpanded ? 330 : 46 }}
      transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 340, damping: 30 }}
      onClick={() => inputRef.current?.focus()}
    >
      <span className="nexora-search-glow" aria-hidden="true" />
      <span className="nexora-search-icon" aria-hidden="true">
        <AnimatePresence mode="wait" initial={false}>
          {isSearching ? (
            <motion.span key="loader" initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }}>
              <Loader2 size={18} className="nexora-search-spinner" />
            </motion.span>
          ) : (
            <motion.span key="search" initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }}>
              <Search size={18} />
            </motion.span>
          )}
        </AnimatePresence>
      </span>
      <motion.input
        ref={inputRef}
        value={value}
        onChange={onChange}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        placeholder={placeholder}
        type="search"
        aria-label={ariaLabel}
        autoFocus={autoFocus}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && value.trim()) onSubmit?.(value.trim());
          if (event.key === 'Escape') {
            event.preventDefault();
            if (value) clear();
            else {
              onEscape?.();
              inputRef.current?.blur();
            }
          }
        }}
        initial={false}
        animate={{ opacity: isExpanded ? 1 : 0, x: isExpanded ? 0 : 8 }}
        transition={{ duration: reduceMotion ? 0 : 0.16 }}
      />
      {shortcutHint && !value && isExpanded ? <kbd className="nexora-search-shortcut">{shortcutHint}</kbd> : null}
      <AnimatePresence>
        {value && isExpanded ? (
          <motion.button
            type="button"
            className="nexora-search-clear"
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              event.preventDefault();
              clear();
            }}
            aria-label="Clear search"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
          >
            <X size={15} />
          </motion.button>
        ) : null}
      </AnimatePresence>
    </motion.label>
  );
});

export default AnimatedSearchField;
