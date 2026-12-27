import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { reportVisit } from "@/lib/visits";

/** Reports every page opened to the visitor log (admin panel -> Tracking). Renders nothing. */
export default function VisitReporter() {
  const { pathname } = useLocation();
  useEffect(() => reportVisit(pathname), [pathname]);
  return null;
}
