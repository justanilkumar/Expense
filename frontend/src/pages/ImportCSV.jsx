import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { Upload, FileWarning, CheckCircle, ArrowLeft, Loader2 } from 'lucide-react';

const ImportCSV = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [jobs, setJobs] = useState([]);
  const [activeJob, setActiveJob] = useState(null);

  useEffect(() => {
    fetchJobs();
  }, [id]);

  const fetchJobs = async () => {
    const res = await api.get(`/import/group/${id}/jobs`);
    setJobs(res.data);
  };

  const handleFileChange = (e) => {
    setFile(e.target.files[0]);
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) return;

    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('groupId', id);

    try {
      const res = await api.post('/import/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setFile(null);
      fetchJobs();
      loadJobDetails(res.data.jobId);
    } catch (err) {
      alert(err.response?.data?.error || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const loadJobDetails = async (jobId) => {
    const res = await api.get(`/import/jobs/${jobId}`);
    setActiveJob(res.data);
  };

  const resolveIssue = async (issueId, action, params) => {
    try {
      await api.post(`/import/issues/${issueId}/resolve`, { action, params });
      loadJobDetails(activeJob.id); // Reload
    } catch (err) {
      alert(err.response?.data?.error || 'Resolution failed');
    }
  };

  const finalizeImport = async () => {
    try {
      await api.post(`/import/jobs/${activeJob.id}/finalize`);
      alert('Import finalized successfully!');
      navigate(`/groups/${id}`);
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to finalize');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center space-x-4">
        <Link to={`/groups/${id}`} className="text-slate-400 hover:text-slate-600">
          <ArrowLeft size={24} />
        </Link>
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Import CSV</h1>
          <p className="text-slate-500 mt-1">Upload an expenses spreadsheet to parse and resolve anomalies.</p>
        </div>
      </div>

      {!activeJob && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="glass-card p-8 text-center border-dashed border-2 border-indigo-200">
            <form onSubmit={handleUpload} className="flex flex-col items-center space-y-4">
              <div className="w-16 h-16 bg-indigo-50 text-indigo-500 rounded-full flex items-center justify-center">
                <Upload size={32} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-800">Upload CSV File</h3>
                <p className="text-sm text-slate-500 mb-4">Support for Splitwise-style exports</p>
              </div>
              <input type="file" accept=".csv" onChange={handleFileChange} className="text-sm file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100" />
              <button type="submit" disabled={!file || uploading} className="btn-primary w-full max-w-xs disabled:opacity-50 flex justify-center">
                {uploading ? <Loader2 className="animate-spin" /> : 'Upload & Scan'}
              </button>
            </form>
          </div>

          <div className="glass-card p-6">
            <h3 className="font-bold text-lg mb-4">Recent Import Jobs</h3>
            <div className="space-y-3">
              {jobs.map(job => (
                <div key={job.id} onClick={() => loadJobDetails(job.id)} className="p-4 border border-slate-100 rounded-xl hover:bg-slate-50 cursor-pointer flex justify-between items-center">
                  <div>
                    <div className="font-medium text-slate-800">{job.name}</div>
                    <div className="text-xs text-slate-500">{new Date(job.createdAt).toLocaleString()}</div>
                  </div>
                  <div className={`px-2 py-1 rounded text-xs font-bold ${job.status === 'COMPLETED' ? 'bg-teal-100 text-teal-700' : 'bg-amber-100 text-amber-700'}`}>
                    {job.status} {job._count?.issues > 0 ? `(${job._count.issues} unresolved)` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeJob && (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4">
          <div className="glass-card p-6 flex justify-between items-center border-t-4 border-t-indigo-500">
            <div>
              <h2 className="text-2xl font-bold">Anomaly Resolution Report</h2>
              <p className="text-slate-500">Job: {activeJob.name} | Status: {activeJob.status}</p>
            </div>
            <div className="flex space-x-3">
              <button onClick={() => setActiveJob(null)} className="btn-secondary">Close</button>
              {activeJob.status !== 'COMPLETED' && (
                <button onClick={finalizeImport} className="btn-primary bg-teal-600 hover:bg-teal-700 flex items-center space-x-2">
                  <CheckCircle size={18} />
                  <span>Finalize Import</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-4">
            {activeJob.issues.map(issue => (
              <div key={issue.id} className={`glass-card p-6 border-l-4 ${issue.resolved ? 'border-l-teal-500 bg-slate-50/50' : issue.severity === 'ERROR' ? 'border-l-rose-500' : 'border-l-amber-500'}`}>
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <div className="flex items-center space-x-2 mb-2">
                      <span className={`text-xs font-bold px-2 py-1 rounded ${issue.resolved ? 'bg-teal-100 text-teal-800' : issue.severity === 'ERROR' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                        {issue.resolved ? 'RESOLVED' : issue.severity}
                      </span>
                      <span className="text-sm font-semibold text-slate-600">Row {issue.rowNumber}</span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-800 mb-1">{issue.issue}</h3>
                    
                    {/* Raw Row Data Snippet */}
                    <div className="text-xs font-mono bg-slate-100 p-2 rounded mt-2 text-slate-600 mb-4 overflow-x-auto">
                      Date: {issue.expenseData.date} | Desc: {issue.expenseData.description} | Payer: {issue.expenseData.paid_by} | Amt: {issue.expenseData.amount} {issue.expenseData.currency} | Split: {issue.expenseData.split_with}
                    </div>

                    {!issue.resolved ? (
                      <div className="space-y-3">
                        <p className="text-sm text-indigo-600 font-medium flex items-center space-x-1">
                          <span>Suggestion:</span> <span>{issue.suggestedAction}</span>
                        </p>
                        
                        {/* Interactive Resolution Controls based on issue string matching heuristics */}
                        <div className="flex flex-wrap gap-2 mt-2">
                          <button onClick={() => resolveIssue(issue.id, 'IGNORE')} className="text-xs bg-slate-200 hover:bg-slate-300 text-slate-700 px-3 py-1.5 rounded-lg transition">
                            Ignore & Skip Row
                          </button>
                          
                          {issue.issue.includes('Unknown member') && (
                            <button onClick={() => {
                              const name = prompt("Enter the exact correct member name to map to:");
                              if (name) resolveIssue(issue.id, 'MAP_MEMBER', { originalName: issue.expenseData.paid_by, targetName: name });
                            }} className="text-xs bg-indigo-100 hover:bg-indigo-200 text-indigo-700 px-3 py-1.5 rounded-lg transition">
                              Map to existing member
                            </button>
                          )}

                          {issue.issue.includes('Unknown member') && (
                            <button onClick={() => {
                              const email = prompt("Enter an email to create this user:");
                              if (email) resolveIssue(issue.id, 'CREATE_MEMBER', { email, name: issue.issue.includes('Payer') ? issue.expenseData.paid_by : prompt('Participant name') });
                            }} className="text-xs bg-teal-100 hover:bg-teal-200 text-teal-700 px-3 py-1.5 rounded-lg transition">
                              Create New Member
                            </button>
                          )}

                          {issue.issue.includes('currency') && (
                            <button onClick={() => resolveIssue(issue.id, 'UPDATE_FIELD', { field: 'currency', value: 'INR' })} className="text-xs bg-blue-100 hover:bg-blue-200 text-blue-700 px-3 py-1.5 rounded-lg transition">
                              Set to INR
                            </button>
                          )}

                          {issue.issue.includes('Settlement recorded') && (
                            <button onClick={() => resolveIssue(issue.id, 'CONVERT_SETTLEMENT')} className="text-xs bg-purple-100 hover:bg-purple-200 text-purple-700 px-3 py-1.5 rounded-lg transition">
                              Convert to Settlement
                            </button>
                          )}
                          
                          {(issue.issue.includes('date') || issue.issue.includes('amount')) && (
                            <button onClick={() => {
                              const val = prompt(`Enter new value for row ${issue.rowNumber}:`);
                              if (val) resolveIssue(issue.id, 'UPDATE_FIELD', { field: issue.issue.includes('date') ? 'date' : 'amount', value: val });
                            }} className="text-xs bg-amber-100 hover:bg-amber-200 text-amber-700 px-3 py-1.5 rounded-lg transition">
                              Fix value manually
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="text-sm text-teal-600 flex items-center space-x-1 mt-2">
                        <CheckCircle size={16} />
                        <span>{issue.actionTaken}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default ImportCSV;
