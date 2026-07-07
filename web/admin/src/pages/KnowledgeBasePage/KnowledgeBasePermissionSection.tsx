import React from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import {
  XIcon,
  UsersIcon,
  ShieldIcon,
  EyeIcon,
  Edit3Icon,
  CrownIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  GlobeIcon,
  LockIcon,
  UserCheckIcon,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  RadioGroup,
  RadioGroupItem,
} from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import type { IKnowledgeBase, IKnowledgeBaseMember, PermissionRole, IUser } from '@/data/mock-data';

interface IKnowledgeBasePermissionSectionProps {
  kbId: string;
  onClose: () => void;
}

const permissionIcons = {
  viewer: EyeIcon,
  editor: Edit3Icon,
  admin: CrownIcon,
};

const permissionLabels = {
  viewer: '查看者',
  editor: '编辑者',
  admin: '管理员',
};

const permissionDescriptions = {
  viewer: '可查看知识库内容和文档',
  editor: '可编辑、上传和删除文档',
  admin: '完全管理权限，包括成员管理',
};

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.1,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, x: 20 },
  visible: {
    opacity: 1,
    x: 0,
    transition: {
      type: 'spring',
      stiffness: 300,
      damping: 24,
    },
  },
};

export default function KnowledgeBasePermissionSection({
  kbId,
  onClose,
}: IKnowledgeBasePermissionSectionProps) {
  const { t } = useTranslation();
  const [knowledgeBase, setKnowledgeBase] = React.useState<IKnowledgeBase | null>(null);
  const [users, setUsers] = React.useState<IUser[]>([]);
  const [isAddMemberDialogOpen, setIsAddMemberDialogOpen] = React.useState(false);
  const [selectedUserId, setSelectedUserId] = React.useState<string>('');
  const [selectedRole, setSelectedRole] = React.useState<PermissionRole>('viewer');
  const [searchQuery, setSearchQuery] = React.useState('');

  React.useEffect(() => {
    const kbData = sessionStorage.getItem('__global_liteknow_knowledgeBases');
    const usersData = sessionStorage.getItem('__global_liteknow_users');
    if (kbData) {
      const kbs: IKnowledgeBase[] = JSON.parse(kbData);
      setKnowledgeBase(kbs.find((kb) => kb.id === kbId) || null);
    }
    if (usersData) {
      setUsers(JSON.parse(usersData));
    }
  }, [kbId]);

  const handleVisibilityChange = (visibility: IKnowledgeBase['visibility']) => {
    if (!knowledgeBase) return;
    
    const updatedKb = { ...knowledgeBase, visibility };
    setKnowledgeBase(updatedKb);
    
    const kbData = sessionStorage.getItem('__global_liteknow_knowledgeBases');
    if (kbData) {
      const kbs: IKnowledgeBase[] = JSON.parse(kbData);
      const updatedKbs = kbs.map((kb) => (kb.id === kbId ? updatedKb : kb));
      sessionStorage.setItem('__global_liteknow_knowledgeBases', JSON.stringify(updatedKbs));
    }
  };

  const handleAddMember = () => {
    if (!knowledgeBase || !selectedUserId) return;
    
    const user = users.find((u) => u.id === selectedUserId);
    if (!user) return;
    
    const newMember: IKnowledgeBaseMember = {
      userId: user.id,
      username: user.username,
      avatar: user.avatar,
      role: selectedRole,
      addedAt: new Date().toISOString(),
    };
    
    const updatedKb = {
      ...knowledgeBase,
      members: [...knowledgeBase.members, newMember],
    };
    setKnowledgeBase(updatedKb);
    
    const kbData = sessionStorage.getItem('__global_liteknow_knowledgeBases');
    if (kbData) {
      const kbs: IKnowledgeBase[] = JSON.parse(kbData);
      const updatedKbs = kbs.map((kb) => (kb.id === kbId ? updatedKb : kb));
      sessionStorage.setItem('__global_liteknow_knowledgeBases', JSON.stringify(updatedKbs));
    }
    
    setIsAddMemberDialogOpen(false);
    setSelectedUserId('');
    setSelectedRole('viewer');
  };

  const handleRemoveMember = (userId: string) => {
    if (!knowledgeBase) return;
    
    const updatedKb = {
      ...knowledgeBase,
      members: knowledgeBase.members.filter((m) => m.userId !== userId),
    };
    setKnowledgeBase(updatedKb);
    
    const kbData = sessionStorage.getItem('__global_liteknow_knowledgeBases');
    if (kbData) {
      const kbs: IKnowledgeBase[] = JSON.parse(kbData);
      const updatedKbs = kbs.map((kb) => (kb.id === kbId ? updatedKb : kb));
      sessionStorage.setItem('__global_liteknow_knowledgeBases', JSON.stringify(updatedKbs));
    }
  };

  const handleChangeMemberRole = (userId: string, role: PermissionRole) => {
    if (!knowledgeBase) return;
    
    const updatedKb = {
      ...knowledgeBase,
      members: knowledgeBase.members.map((m) =>
        m.userId === userId ? { ...m, role } : m
      ),
    };
    setKnowledgeBase(updatedKb);
    
    const kbData = sessionStorage.getItem('__global_liteknow_knowledgeBases');
    if (kbData) {
      const kbs: IKnowledgeBase[] = JSON.parse(kbData);
      const updatedKbs = kbs.map((kb) => (kb.id === kbId ? updatedKb : kb));
      sessionStorage.setItem('__global_liteknow_knowledgeBases', JSON.stringify(updatedKbs));
    }
  };

  const filteredMembers = knowledgeBase?.members.filter((member) =>
    member.username.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const availableUsers = users.filter(
    (u) => !knowledgeBase?.members.some((m) => m.userId === u.id) && u.id !== knowledgeBase?.ownerId
  );

  if (!knowledgeBase) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <p className="text-muted-foreground">知识库不存在</p>
      </div>
    );
  }

  return (
    <motion.div
      className="w-full h-full flex flex-col bg-card rounded-xl border border-border"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-border">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
            <ShieldIcon className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">权限管理</h2>
            <p className="text-sm text-muted-foreground">{knowledgeBase.name}</p>
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <XIcon className="w-5 h-5" />
        </Button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-4 space-y-6">
        {/* Visibility Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <GlobeIcon className="w-4 h-4 text-primary" />
              可见性设置
            </CardTitle>
            <CardDescription>控制谁可以访问这个知识库</CardDescription>
          </CardHeader>
          <CardContent>
            <RadioGroup
              value={knowledgeBase.visibility}
              onValueChange={(v) => handleVisibilityChange(v as IKnowledgeBase['visibility'])}
              className="space-y-3"
            >
              <div
                className={`flex items-start space-x-3 p-4 rounded-lg border transition-all cursor-pointer ${
                  knowledgeBase.visibility === 'public'
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/30'
                }`}
                onClick={() => handleVisibilityChange('public')}
              >
                <RadioGroupItem value="public" id="public" />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <GlobeIcon className="w-4 h-4 text-success" />
                    <Label htmlFor="public" className="font-medium cursor-pointer">
                      公开
                    </Label>
                    <Badge variant="secondary" className="text-xs">所有人可访问</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">
                    组织内所有成员都可以查看和搜索该知识库的内容
                  </p>
                </div>
              </div>

              <div
                className={`flex items-start space-x-3 p-4 rounded-lg border transition-all cursor-pointer ${
                  knowledgeBase.visibility === 'restricted'
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/30'
                }`}
                onClick={() => handleVisibilityChange('restricted')}
              >
                <RadioGroupItem value="restricted" id="restricted" />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <UserCheckIcon className="w-4 h-4 text-warning" />
                    <Label htmlFor="restricted" className="font-medium cursor-pointer">
                      受限
                    </Label>
                    <Badge variant="secondary" className="text-xs">指定成员访问</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">
                    只有被授权的成员可以访问，需要管理员添加成员
                  </p>
                </div>
              </div>

              <div
                className={`flex items-start space-x-3 p-4 rounded-lg border transition-all cursor-pointer ${
                  knowledgeBase.visibility === 'private'
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/30'
                }`}
                onClick={() => handleVisibilityChange('private')}
              >
                <RadioGroupItem value="private" id="private" />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <LockIcon className="w-4 h-4 text-muted-foreground" />
                    <Label htmlFor="private" className="font-medium cursor-pointer">
                      私有
                    </Label>
                    <Badge variant="secondary" className="text-xs">仅自己可见</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">
                    仅创建者可以访问，适合个人工作资料
                  </p>
                </div>
              </div>
            </RadioGroup>
          </CardContent>
        </Card>

        {/* Members List */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <UsersIcon className="w-4 h-4 text-primary" />
                  成员管理
                </CardTitle>
                <CardDescription>管理知识库的访问成员和权限</CardDescription>
              </div>
              <Button
                size="sm"
                onClick={() => setIsAddMemberDialogOpen(true)}
                disabled={knowledgeBase.visibility === 'private' || availableUsers.length === 0}
              >
                <PlusIcon className="w-4 h-4 mr-1" />
                添加成员
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {/* Search */}
            <div className="relative mb-4">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="搜索成员..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>

            {/* Members List */}
            <motion.div
              className="space-y-2"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
            >
              {filteredMembers?.map((member) => {
                const Icon = permissionIcons[member.role];
                return (
                  <motion.div
                    key={member.userId}
                    variants={itemVariants}
                    className="flex items-center justify-between p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <Avatar className="w-9 h-9">
                        <AvatarImage src={member.avatar} />
                        <AvatarFallback>{member.username[0]}</AvatarFallback>
                      </Avatar>
                      <div>
                        <p className="text-sm font-medium">{member.username}</p>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Icon className="w-3 h-3" />
                          {permissionLabels[member.role]}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Select
                        value={member.role}
                        onValueChange={(v) => handleChangeMemberRole(member.userId, v as PermissionRole)}
                      >
                        <SelectTrigger className="w-28 h-8">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="viewer">查看者</SelectItem>
                          <SelectItem value="editor">编辑者</SelectItem>
                          <SelectItem value="admin">管理员</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => handleRemoveMember(member.userId)}
                      >
                        <Trash2Icon className="w-4 h-4" />
                      </Button>
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>

            {filteredMembers?.length === 0 && (
              <div className="text-center py-8 text-muted-foreground">
                <UsersIcon className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">暂无成员</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Permission Info */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">权限说明</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {Object.entries(permissionLabels).map(([role, label]) => {
              const Icon = permissionIcons[role as PermissionRole];
              return (
                <div key={role} className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">{label}</p>
                    <p className="text-xs text-muted-foreground">
                      {permissionDescriptions[role as PermissionRole]}
                    </p>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Add Member Dialog */}
      <Dialog open={isAddMemberDialogOpen} onOpenChange={setIsAddMemberDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>添加成员</DialogTitle>
            <DialogDescription>选择要添加到知识库的成员及其权限</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>选择用户</Label>
              <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                <SelectTrigger>
                  <SelectValue placeholder="选择用户" />
                </SelectTrigger>
                <SelectContent>
                  {availableUsers.map((user) => (
                    <SelectItem key={user.id} value={user.id}>
                      <div className="flex items-center gap-2">
                        <Avatar className="w-5 h-5">
                          <AvatarImage src={user.avatar} />
                          <AvatarFallback className="text-xs">{user.username[0]}</AvatarFallback>
                        </Avatar>
                        {user.username}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>权限角色</Label>
              <Select value={selectedRole} onValueChange={(v) => setSelectedRole(v as PermissionRole)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="viewer">查看者 - 仅查看内容</SelectItem>
                  <SelectItem value="editor">编辑者 - 可编辑文档</SelectItem>
                  <SelectItem value="admin">管理员 - 完全权限</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setIsAddMemberDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleAddMember} disabled={!selectedUserId}>
              添加
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
