import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || "https://gaaqzvfulaemefgjgyfx.supabase.co";
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdhYXF6dmZ1bGFlbWVmZ2pneWZ4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4OTEwNjMsImV4cCI6MjExMjQ2NzA2M30.M-1BKDcOnkt7G2vjlMmnVUQaEI916aI8NNOe6X5-D9Q";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
