"use client";

import {
  ChoiceRow,
  SliderRow,
  TextRow,
  ToggleRow,
} from "@/components/style-controls";
import { type Effect, type ParamValue, type Params, applies } from "@/lib/effects/effect";

/**
 * An effect's controls, rendered from its control definitions rather than
 * written per effect, through the editor's own row shapes. A control that
 * does not apply under the current params is shown disabled rather than
 * hidden, so the panel does not jump as a choice changes.
 */
export function EffectControls({
  effect,
  params,
  onChange,
  disabled,
}: {
  effect: Effect;
  params: Params;
  onChange: (key: string, value: ParamValue) => void;
  disabled?: boolean;
}) {
  return effect.controls.map((control) => {
    const off = disabled || !applies(control, params);
    const name = `${effect.id}-${control.key}`;
    const value = params[control.key];

    switch (control.kind) {
      case "slider":
        return (
          <SliderRow
            key={name}
            label={control.label}
            value={typeof value === "number" ? value : control.min}
            min={control.min}
            max={control.max}
            step={control.step}
            suffix={control.suffix ?? ""}
            disabled={off}
            onChange={(next) => onChange(control.key, next)}
          />
        );
      case "choice":
        return (
          <ChoiceRow
            key={name}
            label={control.label}
            name={name}
            value={String(value)}
            options={control.options}
            columns={Math.min(Math.max(control.options.length, 2), 5) as 2 | 3 | 4 | 5}
            disabled={off}
            onChange={(next) => onChange(control.key, next)}
          />
        );
      case "toggle":
        return (
          <ToggleRow
            key={name}
            id={name}
            label={control.label}
            checked={value === true}
            disabled={off}
            onCheckedChange={(next) => onChange(control.key, next)}
          />
        );
      case "text":
        return (
          <TextRow
            key={name}
            id={name}
            label={control.label}
            value={typeof value === "string" ? value : ""}
            placeholder={control.placeholder}
            disabled={off}
            onChange={(next) => onChange(control.key, next.slice(0, control.maxLength))}
          />
        );
    }
  });
}
