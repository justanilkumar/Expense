import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { Plus, Users } from 'lucide-react';

const Groups = () => {
  const [groups, setGroups] = useState([]);
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    fetchGroups();
  }, []);

  const fetchGroups = async () => {
    try {
      const res = await api.get('/groups');
      setGroups(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/groups', { name, description });
      setIsCreating(false);
      setName('');
      setDescription('');
      fetchGroups();
    } catch (err) {
      console.error('Failed to create group');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold text-slate-900">Your Groups</h1>
        <button onClick={() => setIsCreating(true)} className="btn-primary flex items-center space-x-2">
          <Plus size={18} />
          <span>Create Group</span>
        </button>
      </div>

      {isCreating && (
        <div className="glass-card p-6 animate-in slide-in-from-top-4 fade-in">
          <h3 className="text-lg font-bold mb-4">Create New Group</h3>
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Group Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-field mt-1"
                placeholder="e.g. Goa Trip 2026"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Description (optional)</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="input-field mt-1"
                placeholder="A short description..."
              />
            </div>
            <div className="flex space-x-3">
              <button type="submit" className="btn-primary">Create</button>
              <button type="button" onClick={() => setIsCreating(false)} className="btn-secondary">Cancel</button>
            </div>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {groups.map((group) => (
          <Link key={group.id} to={`/groups/${group.id}`} className="glass-card p-6 hover:shadow-xl hover:-translate-y-1 transition-all group cursor-pointer block">
            <div className="w-12 h-12 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center mb-4 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
              <Users size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-800">{group.name}</h3>
            {group.description && <p className="text-slate-500 mt-2 text-sm">{group.description}</p>}
            <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-sm text-slate-500">
              <span>{group.members?.length || 0} members</span>
              <span className="text-indigo-600 font-medium group-hover:underline">View Details &rarr;</span>
            </div>
          </Link>
        ))}
        {groups.length === 0 && !isCreating && (
          <div className="col-span-full py-12 text-center text-slate-500 bg-slate-100/50 rounded-2xl border border-dashed border-slate-300">
            You are not in any groups yet. Create one to get started!
          </div>
        )}
      </div>
    </div>
  );
};

export default Groups;
