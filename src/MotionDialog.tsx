import { motion } from "motion/react";
import type { HTMLAttributes, ReactNode } from "react";

type MotionDialogProps = HTMLAttributes<HTMLElement> & {
  children: ReactNode;
};

export default function MotionDialog({ children, ...props }: MotionDialogProps) {
  return (
    <motion.section
      {...props}
      initial={{ opacity: 0, y: 14, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 360, damping: 30 }}
    >
      {children}
    </motion.section>
  );
}
