import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json());

// Helper to initialize admin Supabase client on the server
function getAdminSupabase(reqBody: any) {
  const rawUrl = reqBody?.url || process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const rawKey =
    reqBody?.serviceRoleKey ||
    process.env.VITE_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    reqBody?.key ||
    reqBody?.anonKey ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    '';

  const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  const key = typeof rawKey === 'string' ? rawKey.trim() : '';

  if (!url || !key) return null;

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

// 1. Delete Post Server Endpoint
app.post('/api/supabase/delete-post', async (req, res) => {
  try {
    const { postId } = req.body;
    if (!postId) {
      return res.status(400).json({ success: false, error: 'معرّف المنشور مطلوب (postId is required)' });
    }

    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'بيانات الاتصال بـ Supabase (URL / Key) غير متوفرة.' });
    }

    // Safely remove any reports pointing to this post before deleting
    try {
      await supabase.from('eva_reports').delete().eq('target_id', postId);
    } catch {
      // ignore if reports table doesn't exist
    }

    const { error } = await supabase.from('eva_posts').delete().eq('id', postId);
    if (error) {
      console.error('Server error deleting post from Supabase:', error);
      return res.status(400).json({ success: false, error: error.message, details: error });
    }

    return res.json({ success: true, message: 'تم حذف المنشور بنجاح من قاعدة البيانات.' });
  } catch (err: any) {
    console.error('Unhandled server error in delete-post:', err);
    return res.status(500).json({ success: false, error: err.message || 'خطأ غير متوقع في الخادم' });
  }
});

// 2. Ban / Suspend / Unban User Server Endpoint
app.post('/api/supabase/ban-user', async (req, res) => {
  try {
    const { userId, isBanned, status, reason, bannedUntil, bannedAt } = req.body;
    if (!userId) {
      return res.status(400).json({ success: false, error: 'معرّف المستخدم مطلوب (userId is required)' });
    }

    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'بيانات الاتصال بـ Supabase (URL / Key) غير متوفرة.' });
    }

    const payload: Record<string, any> = {
      is_banned: isBanned ?? true,
      status: status || (isBanned ? 'banned' : 'active'),
      ban_reason: reason || null,
      banned_until: bannedUntil || null,
      banned_at: bannedAt || null,
    };

    let { error } = await supabase.from('eva_users').update(payload).eq('id', userId);

    // Fallbacks if some columns do not exist in user's schema
    if (error && error.message?.includes('is_banned')) {
      const fallback = {
        status: status || (isBanned ? 'banned' : 'active'),
        ban_reason: reason || null,
        banned_until: bannedUntil || null,
        banned_at: bannedAt || null,
      };
      const r = await supabase.from('eva_users').update(fallback).eq('id', userId);
      error = r.error;
    } else if (error && (error.message?.includes('ban_reason') || error.message?.includes('status'))) {
      const r = await supabase.from('eva_users').update({ is_banned: isBanned ?? true }).eq('id', userId);
      error = r.error;
    }

    if (error) {
      console.error('Server error updating ban status in Supabase:', error);
      return res.status(400).json({ success: false, error: error.message, details: error });
    }

    return res.json({ success: true, message: 'تم تحديث حالة الحظر بنجاح في قاعدة البيانات.' });
  } catch (err: any) {
    console.error('Unhandled server error in ban-user:', err);
    return res.status(500).json({ success: false, error: err.message || 'خطأ غير متوقع في الخادم' });
  }
});

// 3. Update User (XP / Level / Role)
app.post('/api/supabase/update-user', async (req, res) => {
  try {
    const { userId, updates } = req.body;
    if (!userId || !updates) {
      return res.status(400).json({ success: false, error: 'userId and updates are required' });
    }

    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'Supabase credentials missing' });
    }

    const { error } = await supabase.from('eva_users').update(updates).eq('id', userId);
    if (error) {
      return res.status(400).json({ success: false, error: error.message });
    }

    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Update Post (Hide / Pin / Feature)
app.post('/api/supabase/update-post', async (req, res) => {
  try {
    const { postId, updates } = req.body;
    if (!postId || !updates) {
      return res.status(400).json({ success: false, error: 'postId and updates are required' });
    }

    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'Supabase credentials missing' });
    }

    const { error } = await supabase.from('eva_posts').update(updates).eq('id', postId);
    if (error) {
      return res.status(400).json({ success: false, error: error.message });
    }

    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Resolve / Dismiss Report Action
app.post('/api/supabase/report-action', async (req, res) => {
  try {
    const { reportId, reportUpdates, deletePostId, banUserId, banPayload } = req.body;
    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'Supabase credentials missing' });
    }

    if (deletePostId) {
      await supabase.from('eva_posts').delete().eq('id', deletePostId);
    }

    if (banUserId && banPayload) {
      await supabase.from('eva_users').update(banPayload).eq('id', banUserId);
    }

    if (reportId && reportUpdates) {
      const { error } = await supabase.from('eva_reports').update(reportUpdates).eq('id', reportId);
      if (error) {
        return res.status(400).json({ success: false, error: error.message });
      }
    }

    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Test connection
app.post('/api/supabase/test', async (req, res) => {
  try {
    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, message: 'URL and Key are required.' });
    }

    const { error } = await supabase.from('eva_users').select('id').limit(1);
    if (error) {
      if (error.code === 'PGRST205' || error.message?.includes('does not exist') || error.code === '42P01') {
        return res.json({
          success: true,
          message: 'تم الاتصال بنجاح بمشروع Supabase من الخادم المحمي! الجداول غير موجودة بعد.',
          tablesFound: [],
        });
      }
      return res.status(400).json({ success: false, message: error.message });
    }

    return res.json({
      success: true,
      message: 'تم الاتصال بنجاح في بيئة الخادم المحمية وقاعدة البيانات جاهزة للعمليات!',
      tablesFound: ['eva_users'],
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 7. Fetch all data for live admin mode (bypasses RLS safely via backend)
app.post('/api/supabase/fetch-all', async (req, res) => {
  try {
    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'بيانات الاتصال بـ Supabase غير متوفرة.' });
    }

    const [usersRes, postsRes, reportsRes, auditRes] = await Promise.all([
      supabase.from('eva_users').select('*').order('created_at', { ascending: false }),
      supabase.from('eva_posts').select('*').order('created_at', { ascending: false }),
      supabase.from('eva_reports').select('*').order('created_at', { ascending: false }),
      supabase.from('eva_audit_logs').select('*').order('timestamp', { ascending: false }),
    ]);

    return res.json({
      success: true,
      users: usersRes.data || [],
      posts: postsRes.data || [],
      reports: reportsRes.data || [],
      auditLogs: auditRes.data || [],
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 8. Insert audit log
app.post('/api/supabase/audit-log', async (req, res) => {
  try {
    const { log } = req.body;
    const supabase = getAdminSupabase(req.body);
    if (!supabase || !log) {
      return res.status(400).json({ success: false, error: 'بيانات السجل أو الاتصال غير متوفرة.' });
    }
    const { error } = await supabase.from('eva_audit_logs').insert([log]);
    if (error) {
      return res.status(400).json({ success: false, error: error.message });
    }
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Mount Vite middleware for dev / serve static build in prod
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.use('*', async (req, res, next) => {
      const url = req.originalUrl;
      try {
        let template = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
        template = await vite.transformIndexHtml(url, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
