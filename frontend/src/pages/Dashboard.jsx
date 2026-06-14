import { useEffect, useState, useContext } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { AuthContext } from '../context/AuthContext';
import { TrendingUp, TrendingDown, Users, Plus } from 'lucide-react';

const Dashboard = () => {
  const { user } = useContext(AuthContext);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchGroups = async () => {
      try {
        const res = await api.get('/groups');
        setGroups(res.data);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchGroups();
  }, []);

  if (loading) return <div>Loading dashboard...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Welcome back, {user?.name.split(' ')[0]}!</h1>
        <p className="text-slate-500 mt-1">Here's an overview of your shared expenses.</p>
      </div>

      {/* Aggregate Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="glass-card p-6 border-t-4 border-t-teal-500">
          <div className="flex items-center space-x-3 text-teal-600 mb-2">
            <TrendingUp size={24} />
            <h3 className="font-semibold">You are owed</h3>
          </div>
          <p className="text-3xl font-bold text-slate-900">₹0.00</p>
          <p className="text-sm text-slate-500 mt-2">Across all active groups</p>
        </div>

        <div className="glass-card p-6 border-t-4 border-t-rose-500">
          <div className="flex items-center space-x-3 text-rose-600 mb-2">
            <TrendingDown size={24} />
            <h3 className="font-semibold">You owe</h3>
          </div>
          <p className="text-3xl font-bold text-slate-900">₹0.00</p>
          <p className="text-sm text-slate-500 mt-2">Across all active groups</p>
        </div>

        <div className="glass-card p-6 border-t-4 border-t-indigo-500">
          <div className="flex items-center space-x-3 text-indigo-600 mb-2">
            <Users size={24} />
            <h3 className="font-semibold">Total Groups</h3>
          </div>
          <p className="text-3xl font-bold text-slate-900">{groups.length}</p>
          <Link to="/groups" className="text-sm text-indigo-600 hover:text-indigo-700 mt-2 inline-block font-medium">
            View all groups &rarr;
          </Link>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="mt-8">
        <h2 className="text-xl font-bold text-slate-800 mb-4">Quick Actions</h2>
        <div className="flex gap-4">
          <Link to="/groups" className="btn-primary flex items-center space-x-2">
            <Plus size={18} />
            <span>New Group</span>
          </Link>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
