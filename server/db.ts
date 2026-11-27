import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

// ==========================================
// 1. BASE MONGODB CONNECTION (Build-Safe)
// ==========================================
const isBuilding = process.env.npm_lifecycle_event === 'build';

const buildMongoUri = (): string => {
  if (process.env.MONGO_URI) {
    const uri = process.env.MONGO_URI.trim();
    if (uri.includes('authSource=')) return uri;
    return uri.includes('?') ? `${uri}&authSource=admin` : `${uri}?authSource=admin`;
  }

  const user = process.env.MONGO_USER || 'admin';
  const password = process.env.MONGO_PASSWORD || '';
  const host = process.env.MONGO_HOST || '127.0.0.1:27017';
  const authSource = process.env.MONGO_AUTH_SOURCE || 'admin';

  if (password) {
    return `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}/?authSource=${encodeURIComponent(authSource)}`;
  }

  return `mongodb://${host}/?authSource=${encodeURIComponent(authSource)}`;
};

const BASE_URI = buildMongoUri();

let connection: any;

if (isBuilding) {
  console.log('[DB] Skipping MongoDB connection during Vite build to prevent hanging.');
  // Dummy connection so the ES Module parses without errors or open sockets
  connection = {
    useDb: () => ({
      model: () => ({})
    }),
    on: () => { }
  };
} else {
  // Live connection
  connection = mongoose.createConnection(BASE_URI);
  connection.on('connected', () => console.log(`[DB] Connected to MongoDB`));
  connection.on('error', (err) => console.error('[DB] Connection error:', err));
}

export const isPrismaConnected = true;

// ==========================================
// 2. SCHEMAS
// ==========================================
const adminUserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
}, { timestamps: true });

const promptLogSchema = new mongoose.Schema({
  userName: String,
  userEmail: String,
  userMobile: String,
  promptId: String,
  promptTitle: String,
  originalTemplate: String,
  filledInputs: mongoose.Schema.Types.Mixed,
  finalFilledPrompt: String,
  createdAt: { type: Date, default: Date.now }
}, { collection: 'promptlogs' });

const leadDataSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true },
  mobile: { type: String, default: 'N/A' },
  createdAt: { type: Date, default: Date.now }
}, { strict: false });

const analysisSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'LeadData' },
  name: String,
  scores: mongoose.Schema.Types.Mixed,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date }
}, { collection: 'analyses' });

// Schema for 101 Business Prompts
const promptSchema = new mongoose.Schema({
  number: { type: Number, required: true, unique: true },
  category: {
    type: String,
    required: true,
    enum: ['Marketing', 'Sales', 'Delivery', 'Finance', 'People', 'AI']
  },
  title: { type: String, required: true },
  prompt: { type: String, required: true }
}, { timestamps: true });

// Schema for Exported Emails (tracks exported emails for All Projects or per scope)
const exportedEmailSchema = new mongoose.Schema({
  email: { type: String, required: true, lowercase: true, trim: true },
  scope: { type: String, required: true, default: 'All Projects' },
  exportedAt: { type: Date, default: Date.now },
}, { timestamps: true });

exportedEmailSchema.index({ email: 1, scope: 1 }, { unique: true });

// --- Projects Directory (ported from ProjectsList MERN app) ---
// NOTE: original frontend types declared status 'Active', but the UI/backend
// actually use 'Completed' | 'In progress' | 'Inactive' everywhere, so that is the real enum.
const directoryProjectSchema = new mongoose.Schema({
  name: { type: String, required: true },
  description: { type: String, default: '' },
  type: { type: String, required: true },
  link: { type: String, default: '' },
  isLive: { type: Boolean, default: false },
  date: { type: String, required: true }, // YYYY-MM-DD
  status: { type: String, enum: ['Completed', 'Inactive', 'In progress'], required: true },
  tags: { type: [String], default: [] },
  techStack: { type: [String], default: [] },
  githubUrl: { type: String, default: '' },
  notes: { type: String, default: '' },
}, { timestamps: true });

const directoryProjectTypeSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  color: { type: String, default: 'indigo' },
  isDefault: { type: Boolean, default: false },
}, { timestamps: true });

const formatDirectoryDoc = (doc: any) => {
  const obj = doc.toObject ? doc.toObject() : doc;
  const { _id, __v, ...rest } = obj;
  return { ...rest, id: _id ? _id.toString() : obj.id };
};

export const DIRECTORY_DEFAULT_TYPES = [
  { name: 'Dashboard', color: 'indigo', isDefault: true },
  { name: 'Tracker', color: 'emerald', isDefault: true },
  { name: 'Calculator', color: 'amber', isDefault: true },
  { name: 'AI Tool', color: 'purple', isDefault: false },
  { name: 'Portfolio', color: 'sky', isDefault: false },
  { name: 'Utility', color: 'rose', isDefault: false },
];




// ==========================================
// 3. YOUR DATA SOURCES CONFIGURATION
// ==========================================

// A. Local Databases
const boscoreDb = connection.useDb('boscore');
const promptDbName = process.env.PROMPT_DB_NAME || 'wowos_prompts';
const promptDb = connection.useDb(promptDbName);
const avatarAppDb = connection.useDb('avatar-app');

// Register Models
const AdminUser = boscoreDb.model('AdminUser', adminUserSchema, 'admin_users');
const LeadDataModel = boscoreDb.model('LeadData', leadDataSchema, 'users');
const AnalysisModel = boscoreDb.model('Analysis', analysisSchema, 'analyses');
const ExportedEmailModel = boscoreDb.model('ExportedEmail', exportedEmailSchema, 'exported_emails');

const PromptLeadModel = promptDb.model('PromptUser', leadDataSchema, 'users');
const PromptModel = promptDb.model('Prompt', promptSchema, 'prompts');
const PromptLogModel = promptDb.model('PromptLog', promptLogSchema, 'promptlogs');

// Projects Directory lives in its own DB so existing ProjectsList data is reused as-is
const projectsDb = connection.useDb(process.env.PROJECTS_DB_NAME || 'project-directory');
const DirectoryProjectModel = projectsDb.model('DirectoryProject', directoryProjectSchema, 'projects');
const DirectoryProjectTypeModel = projectsDb.model('DirectoryProjectType', directoryProjectTypeSchema, 'projecttypes');

const avatarSchema = new mongoose.Schema({}, { strict: false });
const AvatarModel = avatarAppDb.model('Avatar', avatarSchema, 'avatars');
const AvatarAppUserModel = avatarAppDb.model('AvatarAppUser', leadDataSchema, 'users');

const localProjects = [
  { siteName: 'BO Score', model: LeadDataModel },
  { siteName: '101 Business Prompts', model: PromptLeadModel },
  { siteName: 'Avatar App', model: AvatarAppUserModel }
];

// B. External APIs Setup
const externalApis = [
  {
    siteName: '80-20 Book',
    prefix: '8020_',
    fetchUrl: 'https://api-80-20-book.wowos.in/api/leads',
    deleteUrl: (id: string) => `https://api-80-20-book.wowos.in/api/leads/${id}`,
    headers: { 'x-api-key': 'db2171d1d5a503502c434ab65fcb0ada8d42a7ba8f56ad678878' }
  },
  {
    siteName: 'Resource Allocator',
    prefix: 'RES_',
    fetchUrl: 'https://resourcesapi.wowos.in/api/leads',
    deleteUrl: (email: string) => `https://resourcesapi.wowos.in/api/leads/${email}`,
    headers: {}
  },
  {
    siteName: 'Sachin Talwar Page',
    prefix: 'STP_',
    fetchUrl: 'https://api.sachintalwar.com/api/leads?limit=1000&skip=0',
    deleteUrl: (id: string) => `https://api.sachintalwar.com/api/leads/${id}`,
    headers: { 'x-api-key': 'hlVbjkYo9gNhVdhvMdYjB9Q0VZ6NkKfP' }
  },
  {
    siteName: 'WOWOS Score',
    prefix: 'WOWOS_',
    fetchUrl: 'https://score.wowos.in/api/leads?limit=1000',
    deleteUrl: (id: string) => `https://score.wowos.in/api/leads/${id}`,
    headers: { 'x-api-key': 'lM2SpmkwXyQzRx1nX9CXjHLRSiW46RVK' }
  }
];


// ==========================================
// 4. DATABASE ABSTRACTION LOGIC
// ==========================================

const formatDoc = (doc: any, siteName: string) => {
  const obj = doc.toObject ? doc.toObject() : doc;
  const { _id, __v, password, passwordHash, resetPasswordOtp, resetPasswordExpires, ...safeData } = obj;
  return {
    ...safeData,
    id: _id ? _id.toString() : obj.id,
    siteName,
  };
};

export const db = {
  adminUser: {
    findUnique: async ({ where }: { where: { username?: string; id?: string } }) => {
      if (where.username) return AdminUser.findOne({ username: where.username });
      if (where.id) return AdminUser.findById(where.id);
      return null;
    },
    update: async ({ where, data }: { where: { id: string }; data: { passwordHash: string } }) => {
      return AdminUser.findByIdAndUpdate(where.id, data, { new: true });
    },
    create: async ({ data }: { data: { username: string; passwordHash: string } }) => {
      return AdminUser.create(data);
    },
  },

  // --- PROMPT LOGS LOGIC ---
  promptLogs: {
    findMany: async () => {
      try {
        const docs = await PromptLogModel.find().sort({ createdAt: -1 });
        return docs.map(doc => {
          const obj = doc.toObject();
          return {
            id: obj._id.toString(),
            userName: obj.userName || 'Unknown User',
            userEmail: obj.userEmail || 'N/A',
            userMobile: obj.userMobile || 'N/A',
            promptTitle: obj.promptTitle || 'Unknown Prompt',
            finalFilledPrompt: obj.finalFilledPrompt || '',
            createdAt: obj.createdAt || new Date()
          };
        });
      } catch (err) {
        console.error('[DB] Failed to fetch prompt logs:', err);
        return [];
      }
    }
  },

  // --- WOWOS SCORE ASSESSMENT LOGS ---
  wowosScoreLogs: {
    findMany: async () => {
      try {
        const res = await fetch('https://score.wowos.in/api/leads?limit=1000', {
          headers: { 'x-api-key': 'lM2SpmkwXyQzRx1nX9CXjHLRSiW46RVK' }
        });
        if (res.ok) {
          const rawData = await res.json();
          const array = Array.isArray(rawData) ? rawData : (rawData.data || []);
          return array.map((item: any) => ({
            id: item.id || item._id,
            name: `${item.firstName || ''} ${item.lastName || ''}`.trim() || 'Unknown',
            email: item.email || 'N/A',
            mobile: item.mobile || 'N/A',
            status: item.assessment?.status || 'N/A',
            yesCount: item.assessment?.yesCount ?? 'N/A',
            yesTotal: item.assessment?.yesTotal ?? 15,
            percentage: item.assessment?.score?.percentage ?? 0,
            tier: item.assessment?.score?.tier || 'N/A',
            createdAt: item.createdAt ? new Date(item.createdAt) : new Date()
          }));
        }
        return [];
      } catch (err) {
        console.error('[DB] Failed to fetch WOWOS Score logs:', err);
        return [];
      }
    }
  },

  sachinTalwarLogs: {
    findMany: async () => {
      try {
        const res = await fetch('https://api.sachintalwar.com/api/leads', {
          headers: { 'x-api-key': 'hlVbjkYo9gNhVdhvMdYjB9Q0VZ6NkKfP' }
        });
        if (res.ok) {
          const rawData = await res.json();
          const array = Array.isArray(rawData) ? rawData : (rawData.data || []);
          return array.map((item: any) => {
            const combinedName = item.firstName ? `${item.firstName} ${item.lastName || ''}`.trim() : null;
            return {
              id: item.id || item._id,
              name: item.name || combinedName || 'Unknown',
              email: item.email || 'N/A',
              mobile: item.mobile || item.phone || 'N/A',
              status: item.assessment?.status || item.status || 'N/A',
              yesCount: item.assessment?.yesCount ?? item.yesCount ?? 'N/A',
              yesTotal: item.assessment?.yesTotal ?? item.yesTotal ?? 15,
              percentage: item.assessment?.score?.percentage ?? item.percentage ?? 0,
              tier: item.assessment?.score?.tier || item.tier || 'N/A',
              createdAt: item.createdAt ? new Date(item.createdAt) : new Date()
            };
          });
        }
        return [];
      } catch (err) {
        console.error('[DB] Failed to fetch Sachin Talwar logs:', err);
        return [];
      }
    }
  },

  // --- PROJECTS DIRECTORY (ported from ProjectsList) ---
  directoryProjects: {
    findMany: async () => {
      const docs = await DirectoryProjectModel.find().sort({ createdAt: -1 });
      return docs.map(formatDirectoryDoc);
    },
    create: async (data: any) => formatDirectoryDoc(await DirectoryProjectModel.create(data)),
    update: async (id: string, data: any) => {
      const { id: _omit, createdAt: _c, updatedAt: _u, ...safe } = data || {};
      const doc = await DirectoryProjectModel.findByIdAndUpdate(id, safe, { returnDocument: 'after', runValidators: true });
      return doc ? formatDirectoryDoc(doc) : null;
    },
    delete: async (id: string) => {
      const doc = await DirectoryProjectModel.findByIdAndDelete(id);
      return doc ? { id } : null;
    },
    importMany: async (items: any[], replaceExisting = false) => {
      if (replaceExisting) await DirectoryProjectModel.deleteMany({});
      const clean = (items || []).map(({ id, _id, createdAt, updatedAt, ...rest }: any) => rest);
      if (!clean.length) return [];
      const inserted = await DirectoryProjectModel.insertMany(clean);
      return inserted.map(formatDirectoryDoc);
    },
  },

  directoryTypes: {
    findMany: async () => {
      // Seed the 6 original default types on first use (original app showed 00/empty until types were created)
      if ((await DirectoryProjectTypeModel.countDocuments()) === 0) {
        await DirectoryProjectTypeModel.insertMany(DIRECTORY_DEFAULT_TYPES).catch(() => {});
      }
      const docs = await DirectoryProjectTypeModel.find().sort({ createdAt: 1 });
      return docs.map(formatDirectoryDoc);
    },
    create: async (data: { name: string; color?: string; isDefault?: boolean }) => {
      const existing = await DirectoryProjectTypeModel.findOne({ name: new RegExp(`^${data.name}$`, 'i') });
      if (existing) return formatDirectoryDoc(existing);
      return formatDirectoryDoc(await DirectoryProjectTypeModel.create(data));
    },
    delete: async (id: string) => {
      const doc = await DirectoryProjectTypeModel.findByIdAndDelete(id);
      return doc ? { id } : null;
    },
  },

  leadData: {
    create: async ({ data }: { data: any }) => {
      const targetProject = localProjects.find(p => p.siteName === data.siteName);
      if (!targetProject) throw new Error(`Project "${data.siteName}" is not local.`);
      const newDoc = await targetProject.model.create(data);
      return formatDoc(newDoc, targetProject.siteName);
    },

    findMany: async ({ where, orderBy }: { where?: { siteName?: string }; orderBy?: any } = {}) => {
      let allLeads: any[] = [];

      for (const project of localProjects) {
        if (where?.siteName && where.siteName !== project.siteName) continue;
        if (!project.model?.find) continue;
        const docs = await project.model.find({});
        allLeads = [...allLeads, ...docs.map(doc => formatDoc(doc, project.siteName))];
      }

      for (const api of externalApis) {
        if (where?.siteName && where.siteName !== api.siteName) continue;

        try {
          const res = await fetch(api.fetchUrl, { headers: api.headers });
          if (res.ok) {
            const rawData = await res.json();
            const leadsArray = Array.isArray(rawData) ? rawData : (rawData.data || []);

            const formattedExt = leadsArray.map((lead: any) => {
              const combinedName = lead.firstName ? `${lead.firstName} ${lead.lastName || ''}`.trim() : null;
              return {
                id: `${api.prefix}${lead.id || lead._id || lead.email}`,
                siteName: api.siteName,
                name: lead.name || combinedName || 'Unknown',
                email: lead.email || 'N/A',
                mobile: lead.mobile || lead.phone || 'N/A',
                createdAt: lead.createdAt ? new Date(lead.createdAt) : new Date()
              };
            });
            allLeads = [...allLeads, ...formattedExt];
          }
        } catch (err) {
          console.error(`[DB] Failed to fetch leads from ${api.siteName}:`, err);
        }
      }

      allLeads.sort((a, b) => {
        const dateA = new Date(a.createdAt || 0).getTime();
        const dateB = new Date(b.createdAt || 0).getTime();
        return orderBy?.createdAt === 'asc' ? dateA - dateB : dateB - dateA;
      });

      return allLeads;
    },

    delete: async ({ where }: { where: { id: string } }) => {
      for (const api of externalApis) {
        if (where.id.startsWith(api.prefix)) {
          const realId = where.id.replace(api.prefix, '');
          try {
            const res = await fetch(api.deleteUrl(realId), { method: 'DELETE', headers: api.headers });
            if (res.ok) return { id: where.id, siteName: api.siteName };
          } catch (err) {
            console.error(`[DB] Failed to delete from ${api.siteName}:`, err);
          }
          return null;
        }
      }

      for (const project of localProjects) {
        const deleted = await project.model.findByIdAndDelete(where.id);
        if (deleted) return formatDoc(deleted, project.siteName);
      }
      return null;
    },

    getUniqueSites: async (): Promise<string[]> => {
      const sites = [
        ...localProjects.map(p => p.siteName),
        ...externalApis.map(api => api.siteName)
      ];
      return sites.sort();
    },
  },

  avatarApp: {
    findAvatars: async () => {
      if (!AvatarModel?.find) return [];
      const docs = await AvatarModel.find().sort({ createdAt: -1 });
      const rawUserIds = docs
        .map((d: any) => (d.get ? d.get('user') : d.user))
        .filter(Boolean);

      let userDocs: any[] = [];
      if (rawUserIds.length && AvatarAppUserModel?.find) {
        userDocs = await AvatarAppUserModel.find(
          { _id: { $in: rawUserIds } },
          { name: 1, email: 1, mobile: 1, createdAt: 1 }
        ).lean();
      }

      const userMap = new Map<string, any>(userDocs.map((u: any) => [u._id.toString(), u]));

      return docs.map((doc: any) => {
        const { _id, __v, ...data } = doc.toObject ? doc.toObject() : doc;
        const rawUserId = data.user
          ? (typeof data.user === 'object' && data.user._id ? data.user._id.toString() : data.user.toString())
          : '';
        const matchedUser = rawUserId ? userMap.get(rawUserId) : null;
        return {
          ...data,
          id: _id ? _id.toString() : '',
          user: rawUserId,
          userName: matchedUser?.name || '',
          userEmail: matchedUser?.email || '',
          userMobile: matchedUser?.mobile || '',
          userInfo: matchedUser ? {
            id: matchedUser._id.toString(),
            name: matchedUser.name,
            email: matchedUser.email,
            mobile: matchedUser.mobile,
          } : null,
        };
      });
    },
    findUsers: async () => {
      if (!AvatarAppUserModel?.find) return [];
      const docs = await AvatarAppUserModel.find(
        {},
        { name: 1, email: 1, mobile: 1, createdAt: 1 }
      ).sort({ createdAt: -1 });
      return docs.map((doc: any) => {
        const { _id, __v, name, email, mobile, createdAt } = doc.toObject ? doc.toObject() : doc;
        return {
          id: _id ? _id.toString() : '',
          name,
          email,
          mobile,
          createdAt,
        };
      });
    },
  },

  analysisData: {
    findMany: async () => {
      try {
        const docs = await AnalysisModel.find()
          .populate({ path: 'userId', select: 'name email mobile' })
          .sort({ createdAt: -1 });

        return docs.map(doc => {
          const obj = doc.toObject();
          return {
            id: obj._id.toString(),
            name: obj.userId?.name || 'Unknown User',
            email: obj.userId?.email || 'N/A',
            mobile: obj.userId?.mobile || 'N/A',
            analysisName: obj.name || 'Unknown Analysis',
            scores: obj.scores,
            createdAt: obj.createdAt || new Date()
          };
        });
      } catch (err) {
        console.error('[DB] Failed to fetch analyses:', err);
        return [];
      }
    }
  },

  resourceLinks: {
    findMany: async () => {
      try {
        const res = await fetch('https://resourcesapi.wowos.in/api/resources');
        return res.ok ? await res.json() : [];
      } catch (err) {
        console.error('[DB] Failed to fetch resources:', err);
        return [];
      }
    },
    create: async (data: { name: string; link: string }) => {
      const res = await fetch('https://resourcesapi.wowos.in/api/resources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (!res.ok) throw new Error('Failed to create resource');
      return await res.json();
    },
    update: async (id: string, data: { name: string; link: string }) => {
      const res = await fetch(`https://resourcesapi.wowos.in/api/resources/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (!res.ok) throw new Error('Failed to update resource');
      return await res.json();
    },
    delete: async (id: string) => {
      const res = await fetch(`https://resourcesapi.wowos.in/api/resources/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete resource');
      return { id };
    }
  },

  resourceLogs: {
    findMany: async () => {
      try {
        const res = await fetch('https://resourcesapi.wowos.in/api/logs');
        if (res.ok) {
          const rawData = await res.json();
          return Array.isArray(rawData) ? rawData : [];
        }
        return [];
      } catch (err) {
        console.error('[DB] Failed to fetch resource logs:', err);
        return [];
      }
    }
  },

  prompt: {
    findMany: async ({ category, search }: { category?: string; search?: string } = {}) => {
      const filter: any = {};
      if (category && category.toLowerCase() !== 'all') {
        filter.category = new RegExp(`^${category}$`, 'i');
      }
      if (search && search.trim()) {
        const q = search.trim();
        filter.$or = [
          { title: { $regex: q, $options: 'i' } },
          { prompt: { $regex: q, $options: 'i' } }
        ];
      }
      const docs = await PromptModel.find(filter).sort({ number: 1 });
      return docs.map(doc => {
        const obj = doc.toObject();
        return { ...obj, id: obj._id.toString(), _id: undefined, __v: undefined };
      });
    },
    findById: async (id: string) => {
      const doc = await PromptModel.findById(id);
      if (!doc) return null;
      const obj = doc.toObject();
      return { ...obj, id: obj._id.toString(), _id: undefined, __v: undefined };
    },
    create: async (data: { number?: number; category: string; title: string; prompt: string }) => {
      let promptNumber = data.number;
      if (!promptNumber) {
        const last = await PromptModel.findOne().sort({ number: -1 });
        promptNumber = last && last.number ? last.number + 1 : 1;
      }
      const newDoc = await PromptModel.create({ ...data, number: promptNumber });
      const obj = newDoc.toObject();
      return { ...obj, id: obj._id.toString(), _id: undefined, __v: undefined };
    },
    update: async (id: string, data: { number?: number; category?: string; title?: string; prompt?: string }) => {
      const updated = await PromptModel.findByIdAndUpdate(id, data, { new: true, runValidators: true });
      if (!updated) return null;
      const obj = updated.toObject();
      return { ...obj, id: obj._id.toString(), _id: undefined, __v: undefined };
    },
    delete: async (id: string) => {
      const deleted = await PromptModel.findByIdAndDelete(id);
      if (!deleted) return null;
      return { id };
    }
  },

  exportedEmails: {
    findMany: async (scope = 'All Projects') => {
      try {
        if (!ExportedEmailModel?.find) return [];
        const filter = scope ? { scope } : {};
        const docs = await ExportedEmailModel.find(filter).lean();
        return docs.map((d: any) => ({
          email: d.email,
          scope: d.scope,
          exportedAt: d.exportedAt,
        }));
      } catch (err) {
        console.error('[DB] Failed to fetch exported emails:', err);
        return [];
      }
    },

    recordMany: async (emails: string[], scope = 'All Projects') => {
      try {
        if (!ExportedEmailModel?.bulkWrite) return { count: 0 };
        const cleanEmails = Array.from(
          new Set(
            emails
              .map(e => (typeof e === 'string' ? e.toLowerCase().trim() : ''))
              .filter(e => e && e !== 'n/a' && e.includes('@'))
          )
        );

        if (cleanEmails.length === 0) return { count: 0 };

        const ops = cleanEmails.map(email => ({
          updateOne: {
            filter: { email, scope },
            update: {
              $setOnInsert: {
                email,
                scope,
                exportedAt: new Date(),
              },
            },
            upsert: true,
          },
        }));

        const result = await ExportedEmailModel.bulkWrite(ops);
        const count = (result.upsertedCount || 0) + (result.modifiedCount || 0);
        return { count };
      } catch (err) {
        console.error('[DB] Failed to save exported emails:', err);
        return { count: 0 };
      }
    },

    reset: async (scope = 'All Projects') => {
      try {
        if (!ExportedEmailModel?.deleteMany) return { deletedCount: 0 };
        const filter = scope ? { scope } : {};
        const result = await ExportedEmailModel.deleteMany(filter);
        return { deletedCount: result.deletedCount || 0 };
      } catch (err) {
        console.error('[DB] Failed to reset exported emails:', err);
        return { deletedCount: 0 };
      }
    },
  }
};

// Only run the admin seeder if we are actually running the server (not building)
if (!isBuilding) {
  AdminUser.countDocuments().then(async (count) => {
    if (count === 0) {
      const passwordHash = await bcrypt.hash('admin123', 10);
      await AdminUser.create({ username: 'admin', passwordHash });
      console.log('[DB] Seeded default admin user.');
    }
  }).catch(err => console.error('[DB] Seeding error:', err));
}