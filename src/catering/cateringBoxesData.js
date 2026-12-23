import {
  addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query,
  runTransaction, serverTimestamp,
} from "firebase/firestore";
import { db } from "../kioskFirebase";

// Catering box register. Shared by every connected device of the restaurant,
// so records and names show up everywhere straight away. Access rules are in
// firestore.rules (cateringBoxes, cateringEmployees).
//
//   cateringBoxes/{auto id}  { name, phone "5551234567", date "YYYY-MM-DD", boxes, givenBy,
//                              status "pending" | "collected",
//                              collectedBy, createdAt, collectedAt }
//   cateringEmployees/list   { names: [...], updatedAt }

export const DEFAULT_EMPLOYEES = ["Vince", "Nithin", "Rohith", "Teja", "Tony", "Unni"];

// The register shows the most recent records; older ones stay in the database.
export const RECORD_LIMIT = 500;

const recordsCol = collection(db, "cateringBoxes");
const employeesDoc = doc(db, "cateringEmployees", "list");

// "  rohith  kumar " -> "Rohith  Kumar" spacing collapsed, first letters capitalised.
export function cleanEmployeeName(raw) {
  return String(raw || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/(^|[\s'-])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());
}

export function employeeNameProblem(name, existing) {
  if (!name) return "Enter a name.";
  if (name.length > 30) return "Keep the name to 30 characters or fewer.";
  if (!/^[\p{L}][\p{L} .'-]*$/u.test(name)) return "Use letters only (spaces, dots, hyphens and apostrophes are fine).";
  if (existing.some((n) => n.toLowerCase() === name.toLowerCase())) return `${name} is already on the list.`;
  return "";
}

export function watchEmployees(onChange, onError) {
  return onSnapshot(
    employeesDoc,
    (snap) => {
      const names = snap.exists() ? snap.data().names : null;
      onChange(Array.isArray(names) && names.length ? names : DEFAULT_EMPLOYEES);
    },
    onError
  );
}

// Adds a name to the shared list. Checked again inside the transaction, so two
// devices adding the same name at once can't create a duplicate.
export async function addEmployee(rawName) {
  const name = cleanEmployeeName(rawName);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(employeesDoc);
    const current = snap.exists() && Array.isArray(snap.data().names) && snap.data().names.length
      ? snap.data().names
      : DEFAULT_EMPLOYEES;
    const problem = employeeNameProblem(name, current);
    if (problem) throw Object.assign(new Error(problem), { userMessage: problem });
    tx.set(employeesDoc, { names: [...current, name], updatedAt: serverTimestamp() });
  });
  return name;
}

// Takes a name off the shared list. Entries that already use the name keep it.
export async function removeEmployee(name) {
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(employeesDoc);
    const current = snap.exists() && Array.isArray(snap.data().names) && snap.data().names.length
      ? snap.data().names
      : DEFAULT_EMPLOYEES;
    const next = current.filter((n) => n !== name);
    if (next.length === current.length) return; // already removed on another device
    if (!next.length) {
      throw Object.assign(new Error("last"), { userMessage: "Keep at least one employee on the list." });
    }
    tx.set(employeesDoc, { names: next, updatedAt: serverTimestamp() });
  });
}

export function watchRecords(onChange, onError) {
  const q = query(recordsCol, orderBy("date", "desc"), limit(RECORD_LIMIT));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => {
        // "estimate" fills in server times (createdAt, collectedAt) straight
        // away with the local time, until the server's own time arrives.
        const data = d.data({ serverTimestamps: "estimate" });
        return {
          id: d.id,
          ...data,
          createdMs: data.createdAt?.toMillis?.() ?? null,
          collectedMs: data.collectedAt?.toMillis?.() ?? null,
          pendingWrite: d.metadata.hasPendingWrites,
        };
      });
      // Newest date first; within a day, the latest entry first.
      rows.sort((a, b) => (a.date === b.date ? (b.createdMs ?? 0) - (a.createdMs ?? 0) : a.date < b.date ? 1 : -1));
      onChange(rows);
    },
    onError
  );
}

export function addRecord({ name, phone, date, boxes, givenBy }) {
  return addDoc(recordsCol, {
    name: name.trim().replace(/\s+/g, " "),
    phone,
    date,
    boxes,
    givenBy,
    status: "pending",
    createdAt: serverTimestamp(),
  });
}

// Deletes an entry for good. The register asks for the report PIN first.
export function deleteRecord(id) {
  return deleteDoc(doc(db, "cateringBoxes", id));
}

// Marks a record collected. Fails if it was already collected (e.g. from
// another device a moment ago), so a record can only be collected once.
export async function collectRecord(id, collectedBy) {
  const ref = doc(db, "cateringBoxes", id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      throw Object.assign(new Error("missing"), { userMessage: "This entry no longer exists." });
    }
    if (snap.data().status !== "pending") {
      const by = snap.data().collectedBy;
      const msg = by ? `Already collected by ${by}.` : "Already collected.";
      throw Object.assign(new Error("collected"), { userMessage: msg });
    }
    tx.update(ref, { status: "collected", collectedBy, collectedAt: serverTimestamp() });
  });
}
