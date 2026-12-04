import { useEffect, useState } from "react";
import { SCHOOL } from "@/lib/school.config";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { ShieldCheck, ShieldOff, CheckCircle, XCircle, Trash2, UserCog, School, ChevronDown, ChevronRight, Users, Plus, Search, MailCheck, MailX, Printer, Download, Send, Pencil, BadgeCheck, Mail, KeyRound } from "lucide-react";
import * as XLSX from "xlsx";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import PasswordInput from "@/components/PasswordInput";
import { useAuth } from "@/hooks/useAuth";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Crown, Star } from "lucide-react";

const PREFECT_TITLES = [
  { value: "prefect", label: "Prefect" },
  { value: "head_girl", label: "Head Girl" },
  { value: "head_boy", label: "Head Boy" },
  { value: "deputy_head_girl", label: "Deputy Head Girl" },
  { value: "deputy_head_boy", label: "Deputy Head Boy" },
] as const;

const TITLE_LABELS: Record<string, string> = PREFECT_TITLES.reduce(
  (acc, t) => ({ ...acc, [t.value]: t.label }),
  {}
);
const LEADERSHIP_TITLES = ["head_girl", "head_boy", "deputy_head_girl", "deputy_head_boy"];
const DEFAULT_PREFECT_PASSWORD = "Prefect@2027";


// Color classes per prefect title (uses semantic-style utility colors; distinct per role)
const TITLE_COLORS: Record<string, string> = {
  head_girl: "border-pink-500/40 bg-pink-500/10 text-pink-600 dark:text-pink-400",
  head_boy: "border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  deputy_head_girl: "border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400",
  deputy_head_boy: "border-cyan-500/40 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
  prefect: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
};

interface UserRow {
  user_id: string; email: string; full_name: string;
  role: string; roleId: string; account_status: string;
  email_verified: boolean | null;
  /** All roles this user holds. */
  roles: string[];
  prefect_title: string | null;
  gender: string | null;
  staff_type: string;
}

interface ClassRow {
  id: string; name: string;
}

interface StudentRow {
  id: string; first_name: string; last_name: string; student_number: string;
}

interface StudentPick {
  id: string; first_name: string; last_name: string; student_number: string; class_id: string;
}

interface UserClassData {
  classes: { id: string; name: string; students: StudentRow[] }[];
}

export default function UserManagement() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [tab, setTab] = useState<"teachers" | "admins" | "non_teaching" | "prefects">("teachers");
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);

  // Class assignment state
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classOpen, setClassOpen] = useState(false);
  const [classUser, setClassUser] = useState<UserRow | null>(null);
  const [assignedClassIds, setAssignedClassIds] = useState<string[]>([]);
  const [savingClasses, setSavingClasses] = useState(false);

  // Add teacher/prefect state
  const [addOpen, setAddOpen] = useState(false);
  const [addRole, setAddRole] = useState<"teacher" | "prefect">("teacher");
  const [addStaffType, setAddStaffType] = useState<"teaching" | "non_teaching">("teaching");
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [adding, setAdding] = useState(false);
  const [studentList, setStudentList] = useState<StudentPick[]>([]);
  const [studentSearch, setStudentSearch] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  // Edit user state
  const [editOpen, setEditOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [saving, setSaving] = useState(false);

  // Expanded rows state
  const [expandedUsers, setExpandedUsers] = useState<Set<string>>(new Set());
  const [userClassData, setUserClassData] = useState<Record<string, UserClassData>>({});
  const [loadingExpand, setLoadingExpand] = useState<Set<string>>(new Set());
  const [resending, setResending] = useState<Set<string>>(new Set());
  const [forceVerifying, setForceVerifying] = useState<Set<string>>(new Set());

  // Export options dialog
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportMode, setExportMode] = useState<"print" | "download">("print");
  const [exportWithClasses, setExportWithClasses] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Reset password state
  const [resetPwOpen, setResetPwOpen] = useState(false);
  const [resetPwUser, setResetPwUser] = useState<UserRow | null>(null);
  const [resetPwValue, setResetPwValue] = useState("");
  const [resettingPw, setResettingPw] = useState(false);
  const [bulkResetting, setBulkResetting] = useState(false);

  // Auto-fill the standard prefect password when adding a prefect
  useEffect(() => {
    if (addOpen && addRole === "prefect") setNewPassword(DEFAULT_PREFECT_PASSWORD);
  }, [addOpen, addRole]);




  async function load() {
    const [{ data: profiles }, { data: roles }, { data: classesData }] = await Promise.all([
      supabase.from("profiles").select("user_id, email, full_name, account_status, prefect_title, gender, staff_type"),
      supabase.from("user_roles").select("id, user_id, role"),
      supabase.from("classes").select("id, name").order("sort_order"),
    ]);
    setClasses(classesData || []);

    let verificationMap: Record<string, boolean> = {};
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/list-users-verification`,
        {
          headers: {
            Authorization: `Bearer ${session?.access_token}`,
            "Content-Type": "application/json",
          },
        }
      );
      if (res.ok) {
        const result = await res.json();
        (result.users || []).forEach((u: any) => {
          verificationMap[u.user_id] = !!u.email_confirmed_at;
        });
      }
    } catch {}

    const mapped = (profiles || []).map((p) => {
      const userRoles = (roles || []).filter((r) => r.user_id === p.user_id);
      // "Primary" role for display: prefer admin if present
      const primary = userRoles.find((r) => r.role === "admin") || userRoles[0];
      return {
        user_id: p.user_id, email: p.email || "", full_name: p.full_name || "",
        role: primary?.role || "teacher", roleId: primary?.id || "",
        account_status: p.account_status || "pending",
        email_verified: verificationMap[p.user_id] ?? null,
        roles: userRoles.map((r) => r.role),
        prefect_title: (p as any).prefect_title ?? null,
        gender: (p as any).gender ?? null,
        staff_type: (p as any).staff_type ?? "teaching",
      };
    });
    mapped.sort((a, b) => {
      if (a.account_status === "pending" && b.account_status !== "pending") return -1;
      if (a.account_status !== "pending" && b.account_status === "pending") return 1;
      return a.email.localeCompare(b.email);
    });
    setUsers(mapped);
  }

  useEffect(() => { load(); }, []);

  async function toggleExpand(userId: string) {
    const next = new Set(expandedUsers);
    if (next.has(userId)) {
      next.delete(userId);
      setExpandedUsers(next);
      return;
    }
    next.add(userId);
    setExpandedUsers(next);

    if (!userClassData[userId]) {
      setLoadingExpand((prev) => new Set(prev).add(userId));
      const { data: ct } = await supabase.from("class_teachers").select("class_id").eq("user_id", userId);
      const classIds = ct?.map((c) => c.class_id) || [];

      if (classIds.length === 0) {
        setUserClassData((prev) => ({ ...prev, [userId]: { classes: [] } }));
        setLoadingExpand((prev) => { const s = new Set(prev); s.delete(userId); return s; });
        return;
      }

      const [{ data: cls }, { data: students }] = await Promise.all([
        supabase.from("classes").select("id, name").in("id", classIds).order("sort_order"),
        supabase.from("students").select("id, first_name, last_name, student_number, class_id").in("class_id", classIds).order("last_name"),
      ]);

      const classesWithStudents = (cls || []).map((c) => ({
        id: c.id,
        name: c.name,
        students: (students || []).filter((s) => s.class_id === c.id),
      }));

      setUserClassData((prev) => ({ ...prev, [userId]: { classes: classesWithStudents } }));
      setLoadingExpand((prev) => { const s = new Set(prev); s.delete(userId); return s; });
    }
  }

  async function toggleRole(u: UserRow) {
    // Switches the user's "primary" role between admin and teacher.
    // If the user holds BOTH roles, this only flips the primary indicator —
    // use grantDualRole / revokeRole to add/remove a second role.
    const newRole = u.role === "admin" ? "teacher" : "admin";
    const { error } = await supabase.from("user_roles").update({ role: newRole }).eq("id", u.roleId);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: `${u.email} is now ${newRole}` }); load();
  }

  async function grantDualRole(u: UserRow) {
    // Add the missing role so the user holds both admin AND teacher.
    const missing = u.roles.includes("admin") ? "teacher" : "admin";
    const { error } = await supabase.from("user_roles").insert({ user_id: u.user_id, role: missing as any });
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: `${u.email} now has both Admin & Teacher access` });
    load();
  }

  async function revokeSecondRole(u: UserRow) {
    // Remove the non-primary role, leaving only the primary.
    const toRemove = u.role === "admin" ? "teacher" : "admin";
    const { error } = await supabase
      .from("user_roles")
      .delete()
      .eq("user_id", u.user_id)
      .eq("role", toRemove as any);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: `Removed ${toRemove} role from ${u.email}` });
    load();
  }

  async function setPrefectTitle(u: UserRow, title: string) {
    const newTitle = title === "prefect" ? null : title;
    if (newTitle && LEADERSHIP_TITLES.includes(newTitle)) {
      const taken = users.find((x) => x.user_id !== u.user_id && x.prefect_title === newTitle);
      if (taken) {
        toast({
          title: "Title already assigned",
          description: `${TITLE_LABELS[newTitle]} is currently held by ${taken.full_name || taken.email}.`,
          variant: "destructive",
        });
        return;
      }
    }
    const { error } = await supabase
      .from("profiles")
      .update({ prefect_title: newTitle } as any)
      .eq("user_id", u.user_id);
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Title updated", description: `${u.full_name || u.email} is now ${TITLE_LABELS[newTitle || "prefect"]}` });
    load();
  }

  async function setGender(u: UserRow, gender: string) {
    const value = gender === "unset" ? null : gender;
    const { error } = await supabase
      .from("profiles")
      .update({ gender: value } as any)
      .eq("user_id", u.user_id);
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Gender updated" });
    load();
  }

  async function setAccountStatus(u: UserRow, status: "approved" | "rejected") {
    const { error } = await supabase.from("profiles").update({ account_status: status } as any).eq("user_id", u.user_id);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: `${u.email} has been ${status}` }); load();
  }

  async function deleteUser(u: UserRow) {
    await supabase.from("class_teachers").delete().eq("user_id", u.user_id);
    const { error: roleErr } = await supabase.from("user_roles").delete().eq("user_id", u.user_id);
    if (roleErr) { toast({ title: "Error deleting role", description: roleErr.message, variant: "destructive" }); return; }
    const { error: profileErr } = await supabase.from("profiles").delete().eq("user_id", u.user_id);
    if (profileErr) { toast({ title: "Error deleting profile", description: profileErr.message, variant: "destructive" }); return; }
    toast({ title: `${u.email} has been deleted` }); setDeleteTarget(null); load();
  }

  async function resetAllPrefectPasswords() {
    const prefects = users.filter((u) => u.roles.includes("prefect"));
    if (prefects.length === 0) {
      toast({ title: "No prefects found", variant: "destructive" });
      return;
    }
    setBulkResetting(true);
    const { data: { session } } = await supabase.auth.getSession();
    let ok = 0;
    for (const p of prefects) {
      try {
        const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-reset-password`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
          body: JSON.stringify({ user_id: p.user_id, new_password: DEFAULT_PREFECT_PASSWORD }),
        });
        if (res.ok) {
          ok++;
          await supabase.from("profiles").update({ login_count: 0, must_change_password: false } as any).eq("user_id", p.user_id);
        }
      } catch {}
    }
    setBulkResetting(false);
    toast({ title: `Reset ${ok} of ${prefects.length} prefect passwords to ${DEFAULT_PREFECT_PASSWORD}` });
  }

  async function openClassDialog(u: UserRow) {

    setClassUser(u);
    const { data } = await supabase.from("class_teachers").select("class_id").eq("user_id", u.user_id);
    setAssignedClassIds((data || []).map((d) => d.class_id));
    setClassOpen(true);
  }

  function toggleClass(classId: string) {
    setAssignedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  }

  async function saveClasses() {
    if (!classUser) return;
    setSavingClasses(true);
    await supabase.from("class_teachers").delete().eq("user_id", classUser.user_id);
    if (assignedClassIds.length > 0) {
      const rows = assignedClassIds.map((class_id) => ({ user_id: classUser.user_id, class_id }));
      const { error } = await supabase.from("class_teachers").insert(rows);
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); setSavingClasses(false); return; }
    }
    toast({ title: `Classes updated for ${classUser.email}` });
    setUserClassData((prev) => { const n = { ...prev }; delete n[classUser.user_id]; return n; });
    setSavingClasses(false);
    setClassOpen(false);
  }

  async function addTeacher() {
    if (!newEmail || !newName || !newPassword) {
      toast({ title: "All fields are required", variant: "destructive" });
      return;
    }
    setAdding(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-teacher`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify({ email: newEmail, password: newPassword, full_name: newName, role: addRole, staff_type: addRole === "prefect" ? "teaching" : addStaffType }),
        }
      );
      const result = await res.json();
      if (!res.ok) {
        toast({ title: "Error", description: result.error, variant: "destructive" });
        setAdding(false);
        return;
      }
      toast({ title: `${addRole === "prefect" ? "Prefect" : "Teacher"} ${newEmail} created successfully` });
      setAddOpen(false);
      setNewEmail("");
      setNewName("");
      setNewPassword("");
      load();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
    setAdding(false);
  }

  async function loadStudents() {
    const { data } = await supabase
      .from("students")
      .select("id, first_name, last_name, student_number, class_id")
      .order("last_name");
    setStudentList((data as any) || []);
  }

  function selectStudent(s: StudentPick) {
    setSelectedStudentId(s.id);
    setStudentSearch("");
    setNewName(`${s.last_name.toUpperCase()}, ${s.first_name}  ${s.student_number}`);
    setNewEmail(`${s.student_number}@${SCHOOL.studentEmailDomain}`);
  }

  function openAddDialog(role: "teacher" | "prefect", staffType: "teaching" | "non_teaching" = "teaching") {
    setAddRole(role);
    setAddStaffType(staffType);
    setNewEmail("");
    setNewName("");
    setNewPassword("");
    setStudentSearch("");
    setSelectedStudentId(null);
    setAddOpen(true);
    if (role === "prefect" && studentList.length === 0) loadStudents();
  }


  async function setStaffType(u: UserRow, value: "teaching" | "non_teaching") {
    const { error } = await supabase.from("profiles").update({ staff_type: value } as any).eq("user_id", u.user_id);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Staff type updated" });
    load();
  }

  function openEditDialog(u: UserRow) {
    setEditUser(u);
    setEditName(u.full_name);
    setEditEmail(u.email);
    setEditOpen(true);
  }

  async function saveEdit() {
    if (!editUser) return;
    if (!editName.trim() || !editEmail.trim()) {
      toast({ title: "Name and email are required", variant: "destructive" });
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: editName.trim(), email: editEmail.trim() } as any)
      .eq("user_id", editUser.user_id);
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      setSaving(false);
      return;
    }
    toast({ title: "User updated successfully" });
    setSaving(false);
    setEditOpen(false);
    load();
  }

  async function resendVerification(u: UserRow) {
    setResending((prev) => new Set(prev).add(u.user_id));
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/resend-verification`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify({ email: u.email }),
        }
      );
      const result = await res.json();
      if (!res.ok) {
        toast({ title: "Error", description: result.error, variant: "destructive" });
      } else {
        toast({ title: "Verification email sent", description: `A verification email has been sent to ${u.email}` });
      }
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
    setResending((prev) => { const s = new Set(prev); s.delete(u.user_id); return s; });
  }

  async function forceVerify(u: UserRow) {
    setForceVerifying((prev) => new Set(prev).add(u.user_id));
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/force-verify-user`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify({ user_id: u.user_id }),
        }
      );
      const result = await res.json();
      if (!res.ok) {
        toast({ title: "Error", description: result.error, variant: "destructive" });
      } else {
        toast({ title: "User verified", description: `${u.email} has been force-verified successfully` });
        load();
      }
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
    setForceVerifying((prev) => { const s = new Set(prev); s.delete(u.user_id); return s; });
  }

  function openResetPwDialog(u: UserRow) {
    setResetPwUser(u);
    setResetPwValue("");
    setResetPwOpen(true);
  }

  async function resetPassword() {
    if (!resetPwUser || !resetPwValue) {
      toast({ title: "Password is required", variant: "destructive" });
      return;
    }
    if (resetPwValue.length < 6) {
      toast({ title: "Password must be at least 6 characters", variant: "destructive" });
      return;
    }
    setResettingPw(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-reset-password`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify({ user_id: resetPwUser.user_id, new_password: resetPwValue }),
        }
      );
      const result = await res.json();
      if (!res.ok) {
        toast({ title: "Error", description: result.error, variant: "destructive" });
      } else {
        toast({ title: "Password reset", description: `Password for ${resetPwUser.email} has been updated` });
        setResetPwOpen(false);
      }
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
    setResettingPw(false);
  }

  function getFilteredUsers() {
    return users.filter((u) => {
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return u.full_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    });
  }

  function openExportDialog(mode: "print" | "download") {
    setExportMode(mode);
    setExportWithClasses(false);
    setExportDialogOpen(true);
  }

  async function executeExport() {
    setExporting(true);
    const filtered = getFilteredUsers();

    let userClassMap: Record<string, string[]> = {};
    if (exportWithClasses) {
      const userIds = filtered.map((u) => u.user_id);
      const { data: ctData } = await supabase
        .from("class_teachers")
        .select("user_id, class_id")
        .in("user_id", userIds);
      const classIds = [...new Set((ctData || []).map((ct) => ct.class_id))];
      let classNameMap: Record<string, string> = {};
      if (classIds.length > 0) {
        const { data: cls } = await supabase.from("classes").select("id, name").in("id", classIds);
        (cls || []).forEach((c) => { classNameMap[c.id] = c.name; });
      }
      (ctData || []).forEach((ct) => {
        if (!userClassMap[ct.user_id]) userClassMap[ct.user_id] = [];
        const name = classNameMap[ct.class_id];
        if (name) userClassMap[ct.user_id].push(name);
      });
      // Sort class names
      Object.values(userClassMap).forEach((arr) => arr.sort());
    }

    if (exportMode === "print") {
      const escapeHtml = (s: unknown) =>
        String(s ?? "").replace(/[&<>"']/g, (c) =>
          ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!)
        );
      const classHeader = exportWithClasses ? "<th>Classes</th>" : "";
      const win = window.open("", "_blank");
      if (!win) { setExporting(false); setExportDialogOpen(false); return; }
      win.document.write(`<html><head><title>User Management</title>
        <style>body{font-family:sans-serif;padding:20px}table{width:100%;border-collapse:collapse;margin-top:16px}
        th,td{border:1px solid #ddd;padding:8px;text-align:left;font-size:13px}th{background:#f5f5f5;font-weight:600}
        h1{font-size:20px}@media print{button{display:none}}</style></head><body>
        <h1>User Management</h1><p>${filtered.length} users</p>
        <table><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Verified</th>${classHeader}</tr>
        ${filtered.map((u) => {
          const classCol = exportWithClasses ? `<td>${escapeHtml((userClassMap[u.user_id] || []).join(", ") || "—")}</td>` : "";
          return `<tr><td>${escapeHtml(u.full_name || "—")}</td><td>${escapeHtml(u.email)}</td><td>${escapeHtml(u.role)}</td><td>${escapeHtml(u.account_status)}</td><td>${u.email_verified === true ? "Yes" : u.email_verified === false ? "No" : "—"}</td>${classCol}</tr>`;
        }).join("")}
        </table><br/><button onclick="window.print()">Print</button></body></html>`);
      win.document.close();
    } else {
      const rows = filtered.map((u) => {
        const base: Record<string, string> = {
          Name: u.full_name || "—",
          Email: u.email,
          Role: u.role,
          Status: u.account_status,
          "Email Verified": u.email_verified === true ? "Yes" : u.email_verified === false ? "No" : "—",
        };
        if (exportWithClasses) {
          base["Classes"] = (userClassMap[u.user_id] || []).join(", ") || "—";
        }
        return base;
      });
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Users");
      XLSX.writeFile(wb, "user-management.xlsx");
    }

    setExporting(false);
    setExportDialogOpen(false);
  }

  function statusBadge(status: string) {
    switch (status) {
      case "approved": return <Badge className="border-success/30 bg-success/10 text-success hover:bg-success/20">Approved</Badge>;
      case "rejected": return <Badge variant="destructive" className="bg-destructive/10 text-destructive hover:bg-destructive/20">Rejected</Badge>;
      default: return <Badge variant="secondary" className="bg-warning/10 text-warning hover:bg-warning/20">Pending</Badge>;
    }
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-4 sm:mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">User Management</h1>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            {tab === "prefects"
              ? "Manage prefect accounts and approvals"
              : tab === "non_teaching"
              ? "Manage non-teaching staff accounts (admin staff, support, cleaners, security, etc.)"
              : tab === "admins"
              ? "Manage administrator accounts and permissions"
              : "Manage teacher accounts, permissions, and class assignments"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => openExportDialog("print")}>
            <Printer className="mr-1.5 h-3.5 w-3.5 sm:mr-2 sm:h-4 sm:w-4" /> Print
          </Button>
          <Button variant="outline" size="sm" onClick={() => openExportDialog("download")}>
            <Download className="mr-1.5 h-3.5 w-3.5 sm:mr-2 sm:h-4 sm:w-4" /> Download
          </Button>
          {tab === "teachers" ? (
            <Button onClick={() => openAddDialog("teacher", "teaching")} size="sm">
              <Plus className="mr-1.5 h-3.5 w-3.5 sm:mr-2 sm:h-4 sm:w-4" /> Add Teacher
            </Button>
          ) : tab === "non_teaching" ? (
            <Button onClick={() => openAddDialog("teacher", "non_teaching")} size="sm">
              <Plus className="mr-1.5 h-3.5 w-3.5 sm:mr-2 sm:h-4 sm:w-4" /> Add Non-Teaching Staff
            </Button>
          ) : tab === "prefects" ? (
            <Button onClick={() => openAddDialog("prefect")} size="sm">
              <Plus className="mr-1.5 h-3.5 w-3.5 sm:mr-2 sm:h-4 sm:w-4" /> Add Prefect
            </Button>
          ) : null}
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="mb-4">
        <TabsList className="grid w-full max-w-3xl grid-cols-4">
          <TabsTrigger value="teachers">
            Teachers
            <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
              {users.filter((u) => (!u.roles.includes("prefect") || u.roles.length > 1) && u.staff_type !== "non_teaching" && !u.roles.includes("admin") && u.roles.includes("teacher")).length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="admins">
            Admins
            <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
              {users.filter((u) => u.roles.includes("admin")).length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="non_teaching">
            Non-Teaching Staff
            <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
              {users.filter((u) => u.staff_type === "non_teaching" && !u.roles.includes("prefect")).length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="prefects">
            Prefects
            <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
              {users.filter((u) => u.roles.includes("prefect") && u.roles.length === 1).length}
            </span>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "prefects" && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3">
          <KeyRound className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <span className="text-sm">
            Standard prefect password: <strong>{DEFAULT_PREFECT_PASSWORD}</strong>. After 2 sign-ins each prefect must set their own password.
          </span>
          <Button size="sm" variant="outline" disabled={bulkResetting} onClick={resetAllPrefectPasswords}>
            {bulkResetting ? "Resetting..." : "Set all prefect passwords"}
          </Button>
        </div>
      )}



      <div className="mb-4 relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by name or email..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-9"
        />
      </div>

      <Card className="shadow-sm">
        <CardContent className="p-0 overflow-x-auto">
          <Table className="min-w-[700px]">
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="w-10"></TableHead>
                <TableHead className="font-semibold">Name</TableHead>
                <TableHead className="font-semibold">Email</TableHead>
                <TableHead className="font-semibold">Role</TableHead>
                {tab === "prefects" && <TableHead className="font-semibold">Title</TableHead>}
                {tab === "prefects" && <TableHead className="font-semibold">Gender</TableHead>}
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="font-semibold">Verified</TableHead>
                <TableHead className="w-64 font-semibold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users
                .filter((u) => {
                  const isPurePrefect = u.roles.includes("prefect") && u.roles.length === 1;
                  const isNonTeaching = u.staff_type === "non_teaching";
                  if (tab === "prefects") {
                    if (!isPurePrefect) return false;
                  } else if (tab === "non_teaching") {
                    if (isPurePrefect) return false;
                    if (!isNonTeaching) return false;
                  } else if (tab === "admins") {
                    if (!u.roles.includes("admin")) return false;
                  } else {
                    // teachers tab: pure teachers (not admin, not prefect-only, not non-teaching)
                    if (isPurePrefect) return false;
                    if (isNonTeaching) return false;
                    if (u.roles.includes("admin")) return false;
                    if (!u.roles.includes("teacher")) return false;
                  }
                  if (!searchQuery) return true;
                  const q = searchQuery.toLowerCase();
                  return u.full_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
                })
                .map((u) => {
                const isExpanded = expandedUsers.has(u.user_id);
                const data = userClassData[u.user_id];
                const isLoading = loadingExpand.has(u.user_id);
                return (
                  <>
                    <TableRow key={u.user_id} className="transition-colors hover:bg-muted/30">
                      <TableCell className="pr-0">
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => toggleExpand(u.user_id)}>
                          {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </Button>
                      </TableCell>
                      <TableCell className="font-medium">{u.full_name || "—"}</TableCell>
                      <TableCell className="text-muted-foreground">{u.email}</TableCell>
                      <TableCell>
                        {u.roles.length >= 2 ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                            <ShieldCheck className="h-3 w-3" />
                            Admin + Teacher
                          </span>
                        ) : (
                          <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${u.role === "admin" ? "text-primary" : "text-muted-foreground"}`}>
                            {u.role === "admin" && <ShieldCheck className="h-3.5 w-3.5" />}
                            {u.role}
                          </span>
                        )}
                      </TableCell>
                      {tab === "prefects" && (
                        <TableCell>
                          <Select
                            value={u.prefect_title || "prefect"}
                            onValueChange={(v) => setPrefectTitle(u, v)}
                          >
                            <SelectTrigger className={`h-8 w-[180px] border ${TITLE_COLORS[u.prefect_title || "prefect"]}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {PREFECT_TITLES.map((t) => (
                                <SelectItem key={t.value} value={t.value}>
                                  <span className={`inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 border ${TITLE_COLORS[t.value]}`}>
                                    {LEADERSHIP_TITLES.includes(t.value) ? (
                                      <Crown className="h-3.5 w-3.5" />
                                    ) : (
                                      <Star className="h-3.5 w-3.5" />
                                    )}
                                    {t.label}
                                  </span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                      )}
                      {tab === "prefects" && (
                        <TableCell>
                          <Select value={u.gender || "unset"} onValueChange={(v) => setGender(u, v)}>
                            <SelectTrigger className="h-8 w-[120px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="unset">— Set —</SelectItem>
                              <SelectItem value="male">Male</SelectItem>
                              <SelectItem value="female">Female</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                      )}
                      <TableCell>{statusBadge(u.account_status)}</TableCell>
                      <TableCell>
                        {u.email_verified === true ? (
                          <Badge className="border-success/30 bg-success/10 text-success hover:bg-success/20 gap-1">
                            <MailCheck className="h-3 w-3" /> Verified
                          </Badge>
                        ) : u.email_verified === false ? (
                          <Badge variant="secondary" className="bg-warning/10 text-warning hover:bg-warning/20 gap-1">
                            <MailX className="h-3 w-3" /> Unverified
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {u.user_id !== currentUser?.id && u.account_status === "pending" && (
                            <>
                              <Button variant="ghost" size="sm" onClick={() => setAccountStatus(u, "approved")} className="h-8 gap-1 text-success hover:bg-success/10 hover:text-success">
                                <CheckCircle className="h-3.5 w-3.5" /> Approve
                              </Button>
                              <Button variant="ghost" size="sm" onClick={() => setAccountStatus(u, "rejected")} className="h-8 gap-1 text-destructive hover:bg-destructive/10 hover:text-destructive">
                                <XCircle className="h-3.5 w-3.5" /> Reject
                              </Button>
                            </>
                          )}
                          {u.user_id !== currentUser?.id && u.account_status !== "pending" && !u.roles.includes("prefect") && (
                            <Button variant="ghost" size="sm" onClick={() => toggleRole(u)} className="h-8 gap-1">
                              {u.role === "admin" ? <ShieldOff className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                              {u.role === "admin" ? "Demote" : "Promote"}
                            </Button>
                          )}
                          {u.user_id !== currentUser?.id && u.account_status !== "pending" && !u.roles.includes("prefect") && (
                            u.roles.length < 2 ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => grantDualRole(u)}
                                className="h-8 gap-1 text-primary hover:bg-primary/10 hover:text-primary"
                                title={`Give ${u.email} both Admin & Teacher access (one login)`}
                              >
                                <ShieldCheck className="h-3.5 w-3.5" /> Grant Dual
                              </Button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => revokeSecondRole(u)}
                                className="h-8 gap-1 text-warning hover:bg-warning/10 hover:text-warning"
                                title="Remove the secondary role"
                              >
                                <ShieldOff className="h-3.5 w-3.5" /> Revoke Dual
                              </Button>
                            )
                          )}
                          <Button variant="ghost" size="icon" className="h-8 w-8" title="Edit User" onClick={() => openEditDialog(u)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8" title="Reset Password" onClick={() => openResetPwDialog(u)}>
                            <KeyRound className="h-3.5 w-3.5 text-orange-500" />
                          </Button>
                          {!u.roles.includes("prefect") && (
                            <Button variant="ghost" size="icon" className="h-8 w-8" title="Manage Classes" onClick={() => openClassDialog(u)}>
                              <School className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {u.email_verified === false && (
                            <>
                              <Button variant="ghost" size="icon" className="h-8 w-8" title="Force Verify Email" onClick={() => forceVerify(u)} disabled={forceVerifying.has(u.user_id)}>
                                <BadgeCheck className={`h-3.5 w-3.5 text-success ${forceVerifying.has(u.user_id) ? "animate-pulse" : ""}`} />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-8 w-8" title="Resend Verification Email" onClick={() => resendVerification(u)} disabled={resending.has(u.user_id)}>
                                <Send className={`h-3.5 w-3.5 text-warning ${resending.has(u.user_id) ? "animate-pulse" : ""}`} />
                              </Button>
                            </>
                          )}
                          {u.user_id !== currentUser?.id && (
                            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setDeleteTarget(u)}>
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                    {isExpanded && (
                      <TableRow key={`${u.user_id}-detail`}>
                        <TableCell colSpan={tab === "prefects" ? 9 : 7} className="bg-muted/20 px-6 py-4">
                          {isLoading ? (
                            <p className="text-sm text-muted-foreground">Loading classes and students...</p>
                          ) : data && data.classes.length > 0 ? (
                            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                              {data.classes.map((c) => (
                                <div key={c.id} className="rounded-lg border bg-card p-3">
                                  <div className="mb-2 flex items-center gap-2">
                                    <School className="h-4 w-4 text-primary" />
                                    <span className="font-semibold text-sm">{c.name}</span>
                                    <Badge variant="secondary" className="ml-auto text-xs">{c.students.length} students</Badge>
                                  </div>
                                  {c.students.length > 0 ? (
                                    <ul className="space-y-1 max-h-40 overflow-y-auto">
                                      {c.students.map((s) => (
                                        <li key={s.id} className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-muted/50">
                                          <Users className="h-3 w-3 text-muted-foreground" />
                                          <span>{s.last_name}, {s.first_name}</span>
                                          <span className="ml-auto font-mono text-muted-foreground">#{s.student_number}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <p className="text-xs text-muted-foreground">No students in this class</p>
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                              <School className="h-4 w-4 opacity-40" />
                              No classes assigned to this user
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    )}
                  </>
                );
              })}
              {users.length === 0 && (
                <TableRow>
                  <TableCell colSpan={tab === "prefects" ? 9 : 7} className="py-12 text-center text-muted-foreground">
                    <UserCog className="mx-auto mb-2 h-8 w-8 opacity-30" />
                    No users found
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete user?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove <strong>{deleteTarget?.email}</strong> and all their class assignments from the system. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteTarget && deleteUser(deleteTarget)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Edit User Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>Update name and email for this user.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label>Full Name</Label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button onClick={saveEdit} disabled={saving}>
              {saving ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manage Classes Dialog */}
      <Dialog open={classOpen} onOpenChange={setClassOpen}>
        <DialogContent className="max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Manage Classes for {classUser?.full_name || classUser?.email}</DialogTitle>
            <DialogDescription>Select which classes this user is assigned to.</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 mb-2">
            <Button variant="outline" size="sm" onClick={() => setAssignedClassIds(classes.map((c) => c.id))}>Select All</Button>
            <Button variant="outline" size="sm" onClick={() => setAssignedClassIds([])}>Deselect All</Button>
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {classes.map((c) => (
              <label key={c.id} className="flex items-center gap-2 rounded-md border p-2 cursor-pointer hover:bg-muted/50 transition-colors">
                <Checkbox checked={assignedClassIds.includes(c.id)} onCheckedChange={() => toggleClass(c.id)} />
                <span className="text-sm">{c.name}</span>
              </label>
            ))}
            {classes.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">No classes available</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClassOpen(false)}>Cancel</Button>
            <Button onClick={saveClasses} disabled={savingClasses}>{savingClasses ? "Saving..." : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Teacher/Prefect Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Add New {addRole === "prefect" ? "Prefect" : addStaffType === "non_teaching" ? "Non-Teaching Staff" : "Teacher"}
            </DialogTitle>
            <DialogDescription>
              Create a new account. They can log in immediately with these credentials.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            {addRole === "teacher" && (
              <div className="space-y-2">
                <Label>Staff Type</Label>
                <Select value={addStaffType} onValueChange={(v) => setAddStaffType(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="teaching">Teaching</SelectItem>
                    <SelectItem value="non_teaching">Non-Teaching</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {addRole === "prefect" && (
              <div className="space-y-2">
                <Label>Search learner</Label>
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="pl-8"
                    placeholder="Name or Acc.# e.g. REDDY or 12116"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                  />
                </div>
                {studentSearch.trim().length > 0 && (
                  <div className="max-h-48 overflow-y-auto rounded-md border divide-y">
                    {studentList
                      .filter((s) => {
                        const q = studentSearch.toLowerCase();
                        return (
                          s.first_name.toLowerCase().includes(q) ||
                          s.last_name.toLowerCase().includes(q) ||
                          s.student_number.toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 40)
                      .map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => selectStudent(s)}
                          className={`w-full text-left px-3 py-2 text-sm hover:bg-muted/60 transition-colors ${selectedStudentId === s.id ? "bg-muted" : ""}`}
                        >
                          <span className="font-medium">{s.last_name.toUpperCase()}, {s.first_name}</span>
                          <span className="ml-2 text-muted-foreground">{s.student_number}</span>
                          <span className="ml-2 text-xs text-muted-foreground">
                            {classes.find((c) => c.id === s.class_id)?.name || ""}
                          </span>
                        </button>
                      ))}
                    {studentList.filter((s) => {
                      const q = studentSearch.toLowerCase();
                      return s.first_name.toLowerCase().includes(q) || s.last_name.toLowerCase().includes(q) || s.student_number.toLowerCase().includes(q);
                    }).length === 0 && (
                      <div className="px-3 py-2 text-sm text-muted-foreground">No learners found</div>
                    )}
                  </div>
                )}
              </div>
            )}
            <div className="space-y-2">

              <Label>Full Name</Label>
              <Input placeholder="e.g. Mrs Smith" value={newName} onChange={(e) => setNewName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" placeholder="e.g. user@school.co.za" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Password</Label>
              <PasswordInput placeholder="Minimum 6 characters" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              {addRole === "prefect" && (
                <p className="text-xs text-muted-foreground">
                  Default prefect password auto-filled. They must set their own after 2 sign-ins.
                </p>
              )}
            </div>
            <Button onClick={addTeacher} disabled={adding} className="w-full">
              {adding ? "Creating..." : `Create Account`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Export Options Dialog */}
      <Dialog open={exportDialogOpen} onOpenChange={setExportDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{exportMode === "print" ? "Print" : "Download"} User List</DialogTitle>
            <DialogDescription>Choose what to include in the export.</DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <label className="flex items-center gap-3 rounded-md border p-3 cursor-pointer hover:bg-muted/40 transition-colors">
              <Checkbox
                checked={exportWithClasses}
                onCheckedChange={(checked) => setExportWithClasses(!!checked)}
              />
              <div>
                <span className="text-sm font-medium">Include assigned classes</span>
                <p className="text-xs text-muted-foreground">e.g. 11B, 10A</p>
              </div>
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExportDialogOpen(false)}>Cancel</Button>
            <Button onClick={executeExport} disabled={exporting}>
              {exporting ? "Preparing…" : exportMode === "print" ? "Print" : "Download"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={resetPwOpen} onOpenChange={setResetPwOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset Password</DialogTitle>
            <DialogDescription>Set a new password for <strong>{resetPwUser?.full_name || resetPwUser?.email}</strong></DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label>New Password</Label>
              <PasswordInput placeholder="Minimum 6 characters" value={resetPwValue} onChange={(e) => setResetPwValue(e.target.value)} />
            </div>
            <Button onClick={resetPassword} disabled={resettingPw} className="w-full">
              {resettingPw ? "Resetting..." : "Reset Password"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}
