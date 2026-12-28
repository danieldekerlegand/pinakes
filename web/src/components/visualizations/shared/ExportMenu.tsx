import React, { useRef, useState } from 'react';
import { Download, FileDown, FileImage, FileText, Code, Check, Copy } from 'lucide-react';
import { Button } from '../../ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '../../ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../../ui/dialog';
import { exportSVG, exportPNG, exportCSV, exportJSON, generateEmbedCode, copyToClipboard } from '../../../lib/visualization/export-utils';
import { useToast } from '../../../hooks/use-toast';

interface ExportMenuProps {
  svgRef?: React.RefObject<SVGSVGElement>;
  data?: any;
  currentView: string;
}

export function ExportMenu({ svgRef, data, currentView }: ExportMenuProps) {
  const button = useRef<HTMLButtonElement>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [embedDialogOpen, setEmbedDialogOpen] = useState(false);
  const [embedCopied, setEmbedCopied] = useState(false);
  const { toast } = useToast();

  const address = new URLSearchParams(window.location.search);
  const embedCode = generateEmbedCode(window.location.origin, {
    view: currentView,
    keep: Object.fromEntries(['layers', 'year'].flatMap((key) => (address.has(key) ? [[key, address.get(key)!]] : []))),
    width: '100%',
    height: 500,
    theme: 'light',
  });

  const handleCopyEmbed = async () => {
    const success = await copyToClipboard(embedCode);
    if (success) {
      setEmbedCopied(true);
      toast({ title: 'Copied', description: 'The code is ready to paste.' });
      setTimeout(() => setEmbedCopied(false), 2000);
    } else {
      toast({ title: 'It could not be copied', description: 'Select the code and copy it by hand.', variant: 'destructive' });
    }
  };

  const handleExportSVG = async () => {
    if (!svgRef?.current) {
      toast({
        title: 'It could not be saved',
        description: 'The picture is not drawn yet. Try again in a moment.',
        variant: 'destructive',
      });
      return;
    }

    setIsExporting(true);
    const filename = `language-${currentView}-${Date.now()}.svg`;
    const success = exportSVG(svgRef.current, filename);

    if (success) {
      toast({
        title: 'Saved',
        description: filename,
      });
    } else {
      toast({
        title: 'It could not be saved',
        description: 'The picture could not be made. Try again.',
        variant: 'destructive',
      });
    }

    setIsExporting(false);
  };

  const handleExportPNG = async () => {
    if (!svgRef?.current) {
      toast({
        title: 'It could not be saved',
        description: 'The picture is not drawn yet. Try again in a moment.',
        variant: 'destructive',
      });
      return;
    }

    setIsExporting(true);
    const filename = `language-${currentView}-${Date.now()}.png`;
    const success = await exportPNG(svgRef.current, filename);

    if (success) {
      toast({
        title: 'Saved',
        description: filename,
      });
    } else {
      toast({
        title: 'It could not be saved',
        description: 'The picture could not be made. Try again.',
        variant: 'destructive',
      });
    }

    setIsExporting(false);
  };

  const handleExportCSV = () => {
    if (!data || (Array.isArray(data) && data.length === 0)) {
      toast({
        title: 'It could not be saved',
        description: 'There is nothing to save yet.',
        variant: 'destructive',
      });
      return;
    }

    setIsExporting(true);
    const filename = `language-${currentView}-data-${Date.now()}.csv`;
    const success = exportCSV(Array.isArray(data) ? data : [data], filename);

    if (success) {
      toast({
        title: 'Saved',
        description: filename,
      });
    } else {
      toast({
        title: 'It could not be saved',
        description: 'The table could not be made. Try again.',
        variant: 'destructive',
      });
    }

    setIsExporting(false);
  };

  const handleExportJSON = () => {
    if (!data) {
      toast({
        title: 'It could not be saved',
        description: 'There is nothing to save yet.',
        variant: 'destructive',
      });
      return;
    }

    setIsExporting(true);
    const filename = `language-${currentView}-data-${Date.now()}.json`;
    const success = exportJSON(data, filename);

    if (success) {
      toast({
        title: 'Saved',
        description: filename,
      });
    } else {
      toast({
        title: 'It could not be saved',
        description: 'The file could not be made. Try again.',
        variant: 'destructive',
      });
    }

    setIsExporting(false);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button ref={button} variant="outline" size="sm" disabled={isExporting}>
            <Download className="h-4 w-4 mr-2" />
            {isExporting ? 'Saving…' : 'Export'}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {svgRef && (
            <>
              <DropdownMenuItem onClick={handleExportSVG}>
                <FileImage className="h-4 w-4 mr-2" />
                Picture to edit (SVG)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportPNG}>
                <FileImage className="h-4 w-4 mr-2" />
                Picture (PNG)
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          {data?.length > 0 && (
            <>
              <DropdownMenuItem onClick={handleExportCSV}>
                <FileText className="h-4 w-4 mr-2" />
                Table (CSV)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportJSON}>
                <FileDown className="h-4 w-4 mr-2" />
                Data (JSON)
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onClick={() => setEmbedDialogOpen(true)}>
            <Code className="h-4 w-4 mr-2" />
            Put it on your own page
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={embedDialogOpen} onOpenChange={setEmbedDialogOpen}>
        <DialogContent className="sm:max-w-lg" onCloseAutoFocus={(event) => { event.preventDefault(); button.current?.focus(); }}>
          <DialogHeader>
            <DialogTitle>Put it on your own page</DialogTitle>
            <DialogDescription>
              Copy this code into a web page, and what you see here appears there.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="relative">
              <pre className="bg-muted rounded-md p-3 text-xs overflow-x-auto whitespace-pre-wrap break-all font-mono">
                {embedCode}
              </pre>
              <Button
                variant="outline"
                size="sm"
                className="absolute top-2 right-2"
                aria-label="Copy the code"
                onClick={handleCopyEmbed}
              >
                {embedCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              It takes the width of the page around it. Change the height in the code if you need to.
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
