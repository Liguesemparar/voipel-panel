"use client";

import { useActionState, useEffect, useState } from "react";
import { Eye, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FOOTER_LINE_MAX, FOOTER_MAX_LINES, HEADER_LINE_MAX, HEADER_MAX_LINES, TITLE_MAX, type ReportSettings } from "@/features/settings/report-settings-shared";
import { saveReportSettingsAction } from "./actions";
import { BrandingPreview } from "./branding-preview";

export function ReportSettingsForm({ initial, defaults }: { initial: ReportSettings; defaults: ReportSettings }) {
  const [state, action, pending] = useActionState(saveReportSettingsAction, {});
  const [v, setV] = useState(initial);
  const set = <K extends keyof ReportSettings>(k: K, value: ReportSettings[K]) => setV((p) => ({ ...p, [k]: value }));

  useEffect(() => {
    if (state.ok) toast.success("Configurações salvas. Os próximos relatórios já saem assim.");
  }, [state]);

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <Card>
        <CardHeader>
          <CardTitle>Cabeçalho e rodapé dos relatórios</CardTitle>
          <CardDescription>Valem para todos os extratos em PDF, de todos os clientes.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
            <div className="space-y-0.5">
              <Label htmlFor="showLogo">Exibir o logotipo da LigueSemParar</Label>
              <p className="text-xs text-muted-foreground">No canto esquerdo do cabeçalho; nas páginas seguintes aparece menor.</p>
            </div>
            <Switch id="showLogo" name="showLogo" checked={v.showLogo} onCheckedChange={(c) => set("showLogo", c)} />
          </div>

          <FormField label="Título do cabeçalho" htmlFor="headerTitle" hint={`Nome da empresa/marca, ao lado do logotipo (até ${TITLE_MAX} caracteres). Pode ficar vazio.`}>
            <Input id="headerTitle" name="headerTitle" value={v.headerTitle} maxLength={TITLE_MAX} onChange={(e) => set("headerTitle", e.target.value)} className="h-9" />
          </FormField>

          <FormField label="Linhas do cabeçalho" htmlFor="headerText" hint={`Uma por linha: contatos, CNPJ, endereço… (até ${HEADER_MAX_LINES} linhas de ${HEADER_LINE_MAX} caracteres).`}>
            <Textarea id="headerText" name="headerText" rows={4} value={v.headerText} onChange={(e) => set("headerText", e.target.value)} />
          </FormField>

          <FormField label="Rodapé" htmlFor="footerText" hint={`Aparece em todas as páginas, acima do número da página (até ${FOOTER_MAX_LINES} linhas de ${FOOTER_LINE_MAX} caracteres).`}>
            <Textarea id="footerText" name="footerText" rows={3} value={v.footerText} onChange={(e) => set("footerText", e.target.value)} />
          </FormField>

          {state.error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="lg" className="h-9 px-4" disabled={pending}>
              <Save /> {pending ? "Salvando…" : "Salvar"}
            </Button>
            <Button type="submit" variant="outline" size="lg" className="h-9" formAction="/api/settings/report-preview" formMethod="post" formTarget="_blank">
              <Eye /> Pré-visualizar PDF
            </Button>
            <Button type="button" variant="ghost" size="lg" className="h-9" onClick={() => setV(defaults)}>
              <RotateCcw /> Restaurar padrão
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <p className="text-sm font-medium">Prévia</p>
        <BrandingPreview title={v.headerTitle} headerText={v.headerText} footerText={v.footerText} showLogo={v.showLogo} />
        <p className="text-center text-xs text-muted-foreground">Maquete aproximada. “Pré-visualizar PDF” gera o arquivo real com os valores acima, sem salvar.</p>
      </div>
    </form>
  );
}
