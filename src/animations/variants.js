export const pageTransition = {
  initial: { opacity: 0, y: 18, filter: 'blur(10px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  exit: { opacity: 0, y: -18, filter: 'blur(10px)' },
  transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] },
};

export const cardHover = {
  rest: { scale: 1, y: 0 },
  hover: {
    scale: 1.055,
    y: -7,
    transition: { duration: 0.2, ease: 'easeOut' },
  },
};

export const rowReveal = {
  hidden: { opacity: 0, y: 24 },
  show: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.44,
      ease: [0.22, 1, 0.36, 1],
      staggerChildren: 0.055,
    },
  },
};

export const splashLogo = {
  initial: { opacity: 0, scale: 0.72, filter: 'blur(14px)' },
  animate: {
    opacity: 1,
    scale: [0.72, 1.02, 1],
    filter: 'blur(0px)',
    transition: {
      opacity: { duration: 0.9, ease: 'easeOut' },
      scale: { duration: 1.35, ease: [0.16, 1, 0.3, 1] },
      filter: { duration: 1.1, ease: 'easeOut' },
    },
  },
  exit: {
    opacity: 0,
    scale: 1.16,
    filter: 'blur(18px)',
    transition: { duration: 0.55, ease: 'easeInOut' },
  },
};
