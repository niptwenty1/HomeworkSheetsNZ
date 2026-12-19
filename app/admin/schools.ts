type StudentWithSchool = { school: string | null };

export function groupStudentsBySchool<T extends StudentWithSchool>(students: T[]) {
  const groups = new Map<string, { key: string; name: string; students: T[] }>();

  for (const student of students) {
    const name = student.school?.trim().replace(/\s+/g, " ") || "";
    const key = name ? `school:${name.toLocaleLowerCase("en-NZ")}` : "missing";
    let group = groups.get(key);
    if (!group) {
      group = { key, name: name || "School not provided", students: [] };
      groups.set(key, group);
    }
    group.students.push(student);
  }

  return [...groups.values()].sort((a, b) => {
    if (a.key === "missing") return 1;
    if (b.key === "missing") return -1;
    return a.name.localeCompare(b.name, "en-NZ");
  });
}
