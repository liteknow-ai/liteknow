import { useState, useCallback } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/**
 * 确认对话框 - 替代 @lark-apaas/client-toolkit 的 showConfirm
 * @param message 确认提示信息
 * @returns Promise<boolean> 用户是否确认
 */
export async function showConfirm(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    const ConfirmDialog = () => {
      const [open, setOpen] = useState(true);

      const handleConfirm = useCallback(() => {
        setOpen(false);
        setTimeout(() => {
          document.body.removeChild(container);
          resolve(true);
        }, 200);
      }, []);

      const handleCancel = useCallback(() => {
        setOpen(false);
        setTimeout(() => {
          document.body.removeChild(container);
          resolve(false);
        }, 200);
      }, []);

      return (
        <AlertDialog open={open} onOpenChange={(v) => { if (!v) handleCancel(); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>确认操作</AlertDialogTitle>
              <AlertDialogDescription>{message}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={handleCancel}>取消</AlertDialogCancel>
              <AlertDialogAction onClick={handleConfirm} className="bg-destructive text-white hover:bg-destructive/90">
                确定
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      );
    };

    import('react-dom/client').then(({ createRoot }) => {
      createRoot(container).render(<ConfirmDialog />);
    });
  });
}
