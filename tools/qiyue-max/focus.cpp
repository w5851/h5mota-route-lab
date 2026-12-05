// Search whole itineraries while reserving separate populations for changes to
// the northern tour and to income before the lucky coin.
#define QIYUE_PROCURE_LIBRARY
#include "procure.cpp"

namespace focused {
using Clock = chrono::steady_clock;
struct Trial {
    int value = -2 * INF, hp = -INF, strictScore = -INF, stuck = -1, debt = 0;
    bool reached = false;
};
struct Choice {
    Order plan;
    Trial trial;
};
struct Island {
    Choice current, best;
    map<pair<int,int>, Choice> reserves;
    int age = 0;
};
filesystem::path output;
int record = -INF, strictChecks = 0, reached = 0;
long long proposals = 0, evaluations = 0;
unordered_map<u64,Trial> cache;
Order incumbent;

int indexOf(const Order& p, int id) {
    return int(find(p.begin(), p.end(), id) - p.begin());
}
void removeId(Order& p, int id) { p.erase(remove(p.begin(), p.end(), id), p.end()); }
void insertBefore(Order& p, Order group, int anchor) {
    if(indexOf(p,anchor)==int(p.size()) || find(group.begin(),group.end(),anchor)!=group.end()) return;
    for(int id:group) if(id>=0) removeId(p,id);
    p.insert(p.begin()+indexOf(p,anchor),group.begin(),group.end());
}
int sample(initializer_list<int> values) { return values.begin()[ri(values.size())]; }
u64 hashOrder(const Order& p) {
    u64 h=41267;
    for(int id:p) h=mixer(h^u64(id+170));
    return h;
}
void publishStatus(string state, int seconds) {
    auto dest=output/"status.json", tmp=output/"status.next";
    { ofstream f(tmp);
      f<<"{\"state\":\""<<state<<"\",\"seconds\":"<<seconds<<",\"proposals\":"<<proposals
       <<",\"evaluations\":"<<evaluations<<",\"modeled_completions\":"<<reached
       <<",\"strict_checks\":"<<strictChecks<<",\"best\":"<<record<<"}\n"; }
    filesystem::rename(tmp,dest);
}
void freeze(const Order& rawSeq, const Order& plan, int score) {
    auto dest=(output/("score-"+to_string(score))).string();
    auto tmp=(output/"writing").string();
    auto r=realSolve(rawSeq,tmp);
    if(!r.complete || r.score!=score) throw runtime_error("strict reconstruction disagrees");
    filesystem::rename(tmp+".ord",dest+".ord");
    filesystem::rename(tmp+".txt",dest+".txt"); // ledger is the commit marker
    record=score; incumbent=plan;
    cerr<<"record "<<score<<" after "<<evaluations<<" evaluations\n";
}
int structuralFailure(const Order& p) {
    bool seen[N]={}; int a=10,d=10;
    for(int i=0;i<int(p.size());i++) {
        int id=p[i]; if(id<0)continue;
        int t=gtype[id];
        if(stage[id]&&!seen[gc[id]])return i;
        seen[gc[id]]=true;
        if(((t==29||t==32)&&a<=d)||(t==31&&a<=16)||(t==33&&a<=10))return i;
        if(t==8)a++; if(t==9)d++; if(t==10)a+=5; if(t==11)d+=5;
    }
    return -1;
}
Trial evaluatePlan(const Order& p) {
    u64 tag=hashOrder(p);
    auto it=cache.find(tag); if(it!=cache.end())return it->second;
    evaluations++;
    Trial t; Order seq; int change=0;
    if(expand(p,seq,change,t.debt)) {
        Exact e=solve(seq);
        if(e.complete) {
            reached++; t.reached=true; t.hp=e.score;
            t.value=e.score+25*min(4,change)-115*t.debt+3*min(0,e.minHP-1);
            if(t.debt==0 && e.score>record) {
                ++strictChecks;
                auto strict=realSolve(seq);
                if(strict.complete) {
                    t.strictScore=strict.score;
                    if(strict.score>record) freeze(seq,p,strict.score);
                }
            }
        } else {
            int j=e.at;
            while(j<int(seq.size()) && seq[j]>=450)j++;
            t.stuck=indexOf(p,j<int(seq.size())?seq[j]:BOSS);
            t.value=-210000+110*max(0,t.stuck)-60*t.debt;
        }
    } else {
        t.stuck=structuralFailure(p);
        t.value=-260000+65*max(0,t.stuck)-50*t.debt;
    }
    if(cache.size()>210000)cache.clear();
    cache.emplace(tag,t);
    return t;
}

// A key shop can move to either physical merchant; expand derives the actual
// key purchases from the new sequence of doors.
void northTemplate(Order& p,int kind) {
    if(kind==0)return;
    if(kind<=3) {
        int pos=indexOf(p,38);
        if(pos==int(p.size())||indexOf(p,25)>pos)return;
        p.erase(p.begin()+pos,p.end());
        Order tail{38,22,21,20,-1,36};
        if(kind!=3)tail.push_back(51);
        if(kind==1)tail.push_back(52);
        Order rooms{50,49,64,48,47,3,17,4,229,ALL,8,9,54,81,BOSS};
        tail.insert(tail.end(),rooms.begin(),rooms.end());
        p.insert(p.end(),tail.begin(),tail.end());
    } else if(kind==4) {
        insertBefore(p,{22,21},38);
    } else if(kind==5) {
        removeId(p,21);removeId(p,22);
        insertBefore(p,{-1,51,52,36,20},19);
    } else if(kind==6) {
        // Enter the north from its central approach, then tour the east.
        insertBefore(p,{-1,65,50,49,48,64,51,36,21,20},159);
    } else if(kind==7) {
        insertBefore(p,{104},8);
        insertBefore(p,{22,21},38);
    } else if(kind==8) {
        // Northeast sector first, southeastern potions after the drain.
        insertBefore(p,{149,134,179,193,208,223,224},36);
    } else {
        insertBefore(p,{42},29);
    }
}
void coinTemplate(Order& p,int kind) {
    if(!kind)return;
    int mark=sample({221,126,86,154,78,159,36});
    if(kind==1)insertBefore(p,{108},mark);
    if(kind==2)insertBefore(p,{15},mark);
    if(kind==3)insertBefore(p,{1},mark);
    if(kind==4)insertBefore(p,{218},mark);
    if(kind==5)insertBefore(p,{93,94,319},mark);
    if(kind==6)insertBefore(p,{15,0,1},mark);
    if(kind==7)insertBefore(p,{159,147,162,132,102,100},84);
    if(kind==8)insertBefore(p,{128,151,165,150},346);
    if(kind==9)insertBefore(p,{58,59},256);
}
void regionalMove(Order& p,bool north) {
    int anchor=north?sample({86,159,73,104,58,25,38,22,21,49,36,8})
                    :sample({185,138,108,91,45,15,93,84,98,220,126,154,159});
    if(north) {
        switch(ri(12)){
        case 0:insertBefore(p,{38,22,21},anchor);break;
        case 1:insertBefore(p,{36,51,52,50},anchor);break;
        case 2:insertBefore(p,{65,50,49,48,64},anchor);break;
        case 3:insertBefore(p,{149,134,179,193,208,223,224},anchor);break;
        case 4:insertBefore(p,{43,44,29,14,239},anchor);break;
        case 5:insertBefore(p,{26,25,38},anchor);break;
        case 6:insertBefore(p,{104},anchor);break;
        case 7:insertBefore(p,{20,36},anchor);break;
        case 8:insertBefore(p,{19,4,229,17,3},anchor);break;
        case 9:insertBefore(p,{13,12,11,236},anchor);break;
        case 10:insertBefore(p,{-1,sample({51,53,63,65,40,22,19})},anchor);break;
        default:removeId(p,sample({19,22,51,52,65,44,58,21,42,48}));}
    } else {
        switch(ri(13)){
        case 0:insertBefore(p,{107,91,105},anchor);break;
        case 1:insertBefore(p,{45,15,0,1},anchor);break;
        case 2:insertBefore(p,{31,256},anchor);break;
        case 3:insertBefore(p,{159,147,162,132},anchor);break;
        case 4:insertBefore(p,{199,198,213},anchor);break;
        case 5:insertBefore(p,{86,71,70},anchor);break;
        case 6:insertBefore(p,{98,220},anchor);break;
        case 7:insertBefore(p,{58,59},anchor);break;
        case 8:insertBefore(p,{93,94},anchor);break;
        case 9:insertBefore(p,{151,165,150},anchor);break;
        case 10:insertBefore(p,{3,4,229},anchor);break;
        case 11:insertBefore(p,{sample({218,108,15,1,78,159,199,87,43,52})},anchor);break;
        default:insertBefore(p,{sample({-1,-2,-3})},anchor);}
    }
}
void localMove(Order& p,bool north,int stuck=-1) {
    int n=int(p.size())-1;
    int pivot=north?indexOf(p,21):indexOf(p,220);
    if(pivot>=n)pivot=north?n-15:n/3;
    int lo=north?max(0,pivot-46):0, hi=north?n:min(n,pivot+25);
    int i,j;
    if(stuck>=0 && stuck<n) {
        i=stuck;j=clamp(i+ri(47)-17,0,n-1);
        if(j==i)return;
        int k=ri(6);
        if(k==0) {p.insert(p.begin()+i,sample({-1,-2,-3}));return;}
        if(k==1 && p[i]>=0) {
            int id=p[i];
            vector<int> near;
            for(int g=0;g<N;g++)if(raw[g]>=4&&raw[g]!=7&&manh(gc[id],g)<=3&&indexOf(p,g)>i)near.push_back(g);
            if(!near.empty())insertBefore(p,{near[ri(near.size())]},id);
            return;
        }
        if(ri(2))swap(i,j);
    } else {
        i=lo+ri(max(1,hi-lo)); j=ri(4)?clamp(i+ri(19)-9,lo,hi):lo+ri(hi-lo+1);
    }
    int len=min(n-i,ri(5)?1:2+ri(5));
    if(j>=i&&j<=i+len)return;
    Order group(p.begin()+i,p.begin()+i+len);
    p.erase(p.begin()+i,p.begin()+i+len);
    if(j>i)j-=len;
    p.insert(p.begin()+j,group.begin(),group.end());
}

pair<int,int> signature(const Order& p,bool north) {
    int prefix=north?indexOf(p,21):indexOf(p,220);
    int gold=0,tools=0;
    for(int i=0;i<prefix;i++)if(p[i]>=0) {
        int t=gtype[p[i]];
        if(t>=22&&t<=34)gold+=mnReward[t];
        if(t==17)gold+=10;
        if(t==12)tools++;
        if(t==19)tools+=20;
        if(t>=4&&t<=6)gold-=sale[t-4];
    }
    return {gold,tools}; // acquisition counts; movement DP tracks tools actually left
}
int run(int argc,char** argv) {
    if(argc!=6)throw runtime_error("focus.exe ledger north|coin seed seconds new_output_dir");
    string mode=argv[2];
    if(mode!="north"&&mode!="coin")throw runtime_error("invalid search mode");
    bool north=mode=="north";rng.seed(stoul(argv[3]));
    int limit=stoi(argv[4]); output=argv[5];
    if(limit<1||!filesystem::create_directory(output))throw runtime_error("need a new output directory");
    init();loadbase();
    auto orig=compress(argv[1]);
    Order rawSeq;int change=0,debt=0;
    if(!expand(orig,rawSeq,change,debt))throw runtime_error("cannot expand seed");
    auto initial=realSolve(rawSeq);
    int reference;ifstream seed(argv[1]);if(!(seed>>reference)||!initial.complete||initial.score!=reference)
        throw runtime_error("starting ledger and strict DP disagree");
    freeze(rawSeq,orig,initial.score);
    qGoldAllowance=north?0:9;qHpFloor=north?0:-400;
    auto start=Clock::now(), heartbeat=start;
    vector<Island> islands(10);
    for(int k=0;k<int(islands.size());k++) {
        auto p=orig;
        if(north)northTemplate(p,k);else coinTemplate(p,k);
        Choice c{p,evaluatePlan(p)};
        islands[k].current=islands[k].best=c;
    }
    publishStatus("running",0);
    for(;;) {
        if((proposals%256)==0){
            auto now=Clock::now();
            int elapsed=int(chrono::duration_cast<chrono::seconds>(now-start).count());
            if(elapsed>=limit){publishStatus("finished",elapsed);break;}
            if(now-heartbeat>=chrono::seconds(4)){publishStatus("running",elapsed);heartbeat=now;}
        }
        auto& island=islands[(proposals/240)%islands.size()];
        proposals++;
        if(++island.age%900==0){
            island.current=island.best;
            if(!island.reserves.empty()&&ri(3)==0) {
                auto it=island.reserves.begin();advance(it,ri(island.reserves.size()));island.current=it->second;
            } else if(ri(12)==0) {
                auto p=incumbent;
                if(north)northTemplate(p,ri(10));else coinTemplate(p,ri(10));
                island.current={p,evaluatePlan(p)};
            }
        }
        Order p=island.current.plan;
        int op=ri(100);
        if(island.current.trial.stuck>=0&&op<64)localMove(p,north,island.current.trial.stuck);
        else if(op<49)localMove(p,north);
        else if(op<72)regionalMove(p,north);
        else adjustment(p);
        if(ri(11)==0)localMove(p,north);
        if(p==island.current.plan)continue;
        Trial t=evaluatePlan(p);
        if(t.value>island.best.trial.value)island.best={p,t};
        if(t.reached&&(ri(80)==0||t.value>=island.best.trial.value)) {
            auto sig=signature(p,north);
            auto it=island.reserves.find(sig);
            if(it!=island.reserves.end()) {if(t.value>it->second.trial.value)it->second={p,t};}
            else if(island.reserves.size()<55)island.reserves.emplace(sig,Choice{p,t});
            else {auto victim=island.reserves.begin();advance(victim,ri(island.reserves.size()));
                  if(victim->second.trial.value<t.value){island.reserves.erase(victim);island.reserves.emplace(sig,Choice{p,t});}}
        }
        double temp=(north?210.:340.)*pow(.09,(island.age%900)/900.);
        if(t.value>=island.current.trial.value ||
           ri(1000000)<1000000.*exp((t.value-island.current.trial.value)/temp))
            island.current={move(p),t};
    }
    return 0;
}
}
#ifndef QIYUE_FOCUS_LIBRARY
int main(int argc,char** argv) {
    try{return focused::run(argc,argv);}
    catch(const exception& e){cerr<<e.what()<<"\n";return 2;}
}
#endif
