import { Checkbox } from "@/components/ui/checkbox";
import type { JobOptions } from "@/lib/data/types";

interface AssigneePickerProps {
  employees: JobOptions["employees"];
  selected: string[];
  onChange: (selected: string[]) => void;
  /** Keeps checkbox IDs unique when the picker appears twice on a page. */
  idPrefix: string;
}

/** Checklist of the business's active team members; any number can be chosen. */
export function AssigneePicker({ employees, selected, onChange, idPrefix }: AssigneePickerProps) {
  if (employees.length === 0) {
    return <p className="text-sm text-muted-foreground">There are no active team members to assign.</p>;
  }
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {employees.map((employee) => {
        const id = `${idPrefix}-${employee.userId}`;
        const checked = selected.includes(employee.userId);
        return (
          <li key={employee.userId}>
            <label
              htmlFor={id}
              className="flex cursor-pointer items-center gap-3 rounded-md border border-border bg-background px-3 py-2"
            >
              <Checkbox
                id={id}
                checked={checked}
                onCheckedChange={(next) =>
                  onChange(
                    next === true
                      ? [...selected, employee.userId]
                      : selected.filter((userId) => userId !== employee.userId),
                  )
                }
              />
              <span className="min-w-0">
                <span className="block truncate text-sm text-foreground">{employee.name}</span>
                <span className="block text-xs text-muted-foreground">{employee.role}</span>
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
