import { motion } from "motion/react";

export default function MotionDialog({ children, ...props }: any) {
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
