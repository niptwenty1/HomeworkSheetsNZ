import { describe, expect, it } from "vitest";
import { groupStudentsBySchool } from "./schools";

describe("groupStudentsBySchool", () => {
  it("groups case and whitespace variants, preserving all learners", () => {
    const students = [
      { id: 1, school: "  Example   School " },
      { id: 2, school: "example school" },
      { id: 3, school: "Another School" },
    ];

    expect(groupStudentsBySchool(students)).toEqual([
      { key: "school:another school", name: "Another School", students: [students[2]] },
      { key: "school:example school", name: "Example School", students: [students[0], students[1]] },
    ]);
  });

  it("groups missing schools separately from a real school with the same label", () => {
    const students = [
      { id: 1, school: null },
      { id: 2, school: "  " },
      { id: 3, school: "School not provided" },
    ];

    expect(groupStudentsBySchool(students)).toEqual([
      { key: "school:school not provided", name: "School not provided", students: [students[2]] },
      { key: "missing", name: "School not provided", students: [students[0], students[1]] },
    ]);
    expect(groupStudentsBySchool([])).toEqual([]);
  });
});
